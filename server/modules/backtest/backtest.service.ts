import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { randomUUID } from 'node:crypto';
import { endpointReturn } from './benchmark';
import { asc, desc, eq } from 'drizzle-orm';
import { backtestRun, backtestTrade } from '@server/database/schema';
import {
  CURRENT_ENGINE_VERSION,
  DEFAULT_COST_ASSUMPTIONS,
  isExecutionMode,
  STRATEGY_VERSION,
  type BacktestAccounting,
  type BacktestParamsSnapshot,
  type BacktestRunDetail,
  type BacktestRunSummary,
  type BacktestTrade,
  type CompareBenchmarksRequest,
  type CompareBenchmarksResponse,
  type ComparisonRow,
  type EngineCostAssumptions,
  type EquityPoint,
  type ExecutionAssumptions,
  type ExecutionMode,
  type MetricValue,
  type PerformanceMetrics,
  type Strategy,
} from '@shared/api.interface';
import { StrategiesService } from '@server/modules/strategies/strategies.service';
import {
  DataImportService,
  checksumBars,
  type BarsWithWarmup,
  type DatasetInfo,
  isSyntheticData,
} from '@server/modules/data-import/data-import.service';
import {
  DEFAULT_ENGINE_COSTS,
  runBacktest,
  type EngineOptions,
  type EngineParams,
  type EngineResult,
} from './backtest-engine';

type RunRow = typeof backtestRun.$inferSelect;
type TradeRow = typeof backtestTrade.$inferSelect;

export interface ExecuteBacktestInput {
  strategyId: string;
  symbol: string;
  startDate: string;
  endDate: string;
  initialCapital?: number;
  executionMode?: ExecutionMode;
  costs?: Partial<EngineCostAssumptions>;
  persist?: boolean;
}

const COST_LIMITS: Record<keyof EngineCostAssumptions, number> = {
  commissionPerOrder: 100,
  commissionPct: 5,
  slippagePct: 5,
  spreadPct: 10,
  borrowRateAnnualPct: 100,
  riskFreeRatePct: 30,
};

export function sanitizeCosts(
  input?: Partial<EngineCostAssumptions> | null,
): EngineCostAssumptions {
  const merged: EngineCostAssumptions = {
    ...DEFAULT_COST_ASSUMPTIONS,
    ...(input ?? {}),
  };
  const keys = Object.keys(COST_LIMITS) as (keyof EngineCostAssumptions)[];
  for (const key of keys) {
    const value = merged[key];
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException(`交易成本参数 ${key} 不合法`);
    }
    if (value > COST_LIMITS[key]) {
      throw new BadRequestException(`交易成本参数 ${key} 超出合理范围`);
    }
    merged[key] = value;
  }
  return merged;
}

function resolveExecutionMode(raw?: string | null): ExecutionMode {
  if (!raw) return 'next_open';
  if (isExecutionMode(raw)) return raw;
  throw new BadRequestException('执行模式仅支持 next_open 或 same_close');
}

function toEngineParams(strategy: Strategy): BacktestParamsSnapshot {
  return {
    emaFast: strategy.emaFast,
    emaMid: strategy.emaMid,
    emaSlow: strategy.emaSlow,
    riskPerTrade: strategy.riskPerTrade,
    maxExposure: strategy.maxExposure,
    adrMin: strategy.adrMin,
    gainMin1m: strategy.gainMin1m,
    stopPctMin: strategy.stopPctMin,
    stopPctMax: strategy.stopPctMax,
    trimAtR: strategy.trimAtR,
    trimPct: strategy.trimPct,
    allowShort: strategy.allowShort,
    anchorLookback: strategy.params.anchorLookback ?? 20,
    emaConvergePct: strategy.params.emaConvergePct ?? 1.5,
  };
}

function parseEquityCurve(raw: unknown): EquityPoint[] {
  const out: EquityPoint[] = [];
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (
        typeof obj.date === 'string' &&
        typeof obj.equity === 'number' &&
        typeof obj.drawdown === 'number'
      ) {
        out.push({ date: obj.date, equity: obj.equity, drawdown: obj.drawdown });
      }
    }
  }
  return out;
}

function parseParamsSnapshot(raw: unknown): BacktestParamsSnapshot {
  const fallback: BacktestParamsSnapshot = {
    emaFast: 9,
    emaMid: 21,
    emaSlow: 50,
    riskPerTrade: 0.5,
    maxExposure: 35,
    adrMin: 5,
    gainMin1m: 30,
    stopPctMin: 1,
    stopPctMax: 4,
    trimAtR: 3,
    trimPct: 15,
    allowShort: true,
    anchorLookback: 20,
    emaConvergePct: 1.5,
  };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    type NumericParamKey =
      | 'emaFast'
      | 'emaMid'
      | 'emaSlow'
      | 'riskPerTrade'
      | 'maxExposure'
      | 'adrMin'
      | 'gainMin1m'
      | 'stopPctMin'
      | 'stopPctMax'
      | 'trimAtR'
      | 'trimPct'
      | 'anchorLookback'
      | 'emaConvergePct';
    const keys: NumericParamKey[] = [
      'emaFast',
      'emaMid',
      'emaSlow',
      'riskPerTrade',
      'maxExposure',
      'adrMin',
      'gainMin1m',
      'stopPctMin',
      'stopPctMax',
      'trimAtR',
      'trimPct',
      'anchorLookback',
      'emaConvergePct',
    ];
    for (const key of keys) {
      const value = obj[key];
      if (typeof value === 'number') fallback[key] = value;
    }
    if (typeof obj.allowShort === 'boolean') fallback.allowShort = obj.allowShort;
  }
  return fallback;
}

function isPerformanceMetrics(raw: unknown): raw is PerformanceMetrics {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.totalTrades === 'number' &&
    typeof obj.totalReturnPct === 'number' &&
    Array.isArray(obj.monthlyReturns) &&
    Array.isArray(obj.annualReturns)
  );
}

function parseMetrics(raw: unknown): PerformanceMetrics | null {
  return isPerformanceMetrics(raw) ? raw : null;
}

function parseCostAssumptions(raw: unknown): EngineCostAssumptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.slippagePct !== 'number') return null;
  return {
    commissionPerOrder: Number(obj.commissionPerOrder ?? 0),
    commissionPct: Number(obj.commissionPct ?? 0),
    slippagePct: Number(obj.slippagePct ?? 0),
    spreadPct: Number(obj.spreadPct ?? 0),
    borrowRateAnnualPct: Number(obj.borrowRateAnnualPct ?? 0),
    riskFreeRatePct: Number(obj.riskFreeRatePct ?? 0),
  };
}

function parseExecutionAssumptions(raw: unknown): ExecutionAssumptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.mode !== 'string' || typeof obj.fillsAt !== 'string') return null;
  return {
    mode: isExecutionMode(obj.mode) ? obj.mode : 'next_open',
    fillsAt: obj.fillsAt,
    stopAndTrimSameBar: String(obj.stopAndTrimSameBar ?? ''),
    gapRule: String(obj.gapRule ?? ''),
    entryStopRule: String(obj.entryStopRule ?? ''),
    finalBarRule: String(obj.finalBarRule ?? ''),
    costModel: String(obj.costModel ?? ''),
    warmupBars: Number(obj.warmupBars ?? 0),
  };
}

function parseWarnings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item: unknown): item is string => typeof item === 'string');
}

function resolveMetric(
  metrics: PerformanceMetrics | null,
  key: 'profitFactor' | 'sharpeRatio',
  legacyValue: number,
  totalTrades: number,
): MetricValue {
  if (metrics) return metrics[key];
  if (key === 'profitFactor') {
    if (legacyValue >= 999) return 'Infinity';
    if (legacyValue === 0 && totalTrades === 0) return null;
    return legacyValue;
  }
  return legacyValue;
}

function mapRunSummary(row: RunRow): BacktestRunSummary {
  const metrics = parseMetrics(row.metrics);
  const totalTrades = row.totalTrades;
  return {
    id: row.id,
    strategyId: row.strategyId,
    strategyName: row.strategyName,
    symbol: row.symbol,
    startDate: row.startDate,
    endDate: row.endDate,
    initialCapital: Number(row.initialCapital),
    finalEquity: Number(row.finalEquity),
    totalReturnPct: Number(row.totalReturnPct),
    winRate: Number(row.winRate),
    avgWinPct: Number(row.avgWinPct),
    avgLossPct: Number(row.avgLossPct),
    profitFactor: resolveMetric(metrics, 'profitFactor', Number(row.profitFactor), totalTrades),
    sharpeRatio: resolveMetric(metrics, 'sharpeRatio', Number(row.sharpeRatio), totalTrades),
    maxDrawdownPct: Number(row.maxDrawdownPct),
    totalTrades,
    status: row.status,
    engineVersion: row.engineVersion ?? '1.0',
    strategyVersion: row.strategyVersion ?? '1.0',
    executionMode: isExecutionMode(row.executionMode) ? row.executionMode : 'same_close',
    createdAt: row.createdAt.toISOString(),
  };
}

function mapTrade(row: TradeRow): BacktestTrade {
  return {
    id: row.id,
    entryDate: row.entryDate,
    exitDate: row.exitDate,
    entryPrice: Number(row.entryPrice),
    exitPrice: Number(row.exitPrice),
    direction: row.direction === 'SHORT' ? 'SHORT' : 'LONG',
    quantity: Number(row.quantity),
    pnl: Number(row.pnl),
    returnPct: Number(row.returnPct),
    rMultiple: Number(row.rMultiple),
    exitReason: row.exitReason,
  };
}

function buildExecutionAssumptions(
  mode: ExecutionMode,
  warmupBars: number,
  costs: EngineCostAssumptions,
  stopPctMin: number,
  stopPctMax: number,
): ExecutionAssumptions {
  const fillsAt =
    mode === 'next_open'
      ? 'T 日收盘后生成信号；T+1 开盘价（含滑点与半价差）成交；跳空穿越止损按开盘价成交'
      : 'T 日收盘生成信号并在同一收盘价成交（存在前视偏差，仅供历史对照）';
  return {
    mode,
    fillsAt,
    stopAndTrimSameBar: '开盘已越过减仓价时先减仓，余仓按保本止损处理。仅在日内先后不明时优先止损',
    gapRule: '开盘跳空穿越止损/减仓价时按开盘价成交，不按理论价成交',
    entryStopRule: `T+1 原始开盘价触及或越过预设止损则放弃该笔入场；否则按实际成交价重算止损距离并限制在 [${stopPctMin}%, ${stopPctMax}%] 区间（超出上限则收紧止损），风险预算不变`,
    finalBarRule:
      mode === 'next_open'
        ? '最后一个交易日生成的信号不执行（没有后续成交K线）'
        : '最后一日收盘信号可成交（历史对照模式）',
    costModel: `滑点 ${costs.slippagePct}%/次执行；买卖价差按半价差 ${costs.spreadPct / 2}%/边单边计一次（不与滑点重复计算）；佣金每笔 $${costs.commissionPerOrder} + 名义金额 ${costs.commissionPct}%；做空借券费按隔夜持仓及自然日计提，年化 ${costs.borrowRateAnnualPct}%；无风险利率 ${costs.riskFreeRatePct}%`,
    warmupBars,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface BacktestBatch {
  runs: (typeof backtestRun.$inferInsert)[];
  trades: (typeof backtestTrade.$inferInsert)[];
}

interface WindowContext extends BarsWithWarmup {
  strategy: Strategy;
  dataset: DatasetInfo;
  batch: BacktestBatch;
}

// A regression shares one price/strategy snapshot. Flush its child rows in
// bounded statements in the same transaction as the final summary.
export async function saveBatch(db: Pick<PostgresJsDatabase, 'insert'>, batch: BacktestBatch) {
  for (let i = 0; i < batch.runs.length; i += 20) {
    await db.insert(backtestRun).values(batch.runs.slice(i, i + 20));
  }
  for (let i = 0; i < batch.trades.length; i += 500) {
    await db.insert(backtestTrade).values(batch.trades.slice(i, i + 500));
  }
}

@Injectable()
export class BacktestService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly strategiesService: StrategiesService,
    private readonly dataImportService: DataImportService,
  ) {}

  async execute(input: ExecuteBacktestInput, context?: WindowContext): Promise<BacktestRunDetail> {
    if (input.startDate > input.endDate) {
      throw new BadRequestException('开始日期不能晚于结束日期');
    }
    const strategy = context?.strategy ?? await this.strategiesService.get(input.strategyId);
    const symbol = input.symbol.trim().toUpperCase();
    const executionMode = resolveExecutionMode(input.executionMode);
    const costs = sanitizeCosts(input.costs);
    const paramsSnapshot: BacktestParamsSnapshot = toEngineParams(strategy);
    const engineParams: EngineParams = { ...paramsSnapshot };
    const initialCapital = input.initialCapital ?? 100000;
    if (!Number.isFinite(initialCapital) || !(initialCapital >= 1000)) {
      throw new BadRequestException('初始资金需不少于 1000 美元');
    }

    const warmupNeeded = Math.max(
      strategy.emaSlow + 1,
      21,
      paramsSnapshot.anchorLookback,
    );
    const { bars, warmupCount, mainCount } =
      context ?? await this.dataImportService.getBarsWithWarmup(
        symbol,
        input.startDate,
        input.endDate,
        warmupNeeded,
      );
    if (mainCount === 0) {
      throw new BadRequestException('该区间没有行情数据，请先在数据管理中导入');
    }
    if (mainCount < 2) throw new BadRequestException('所选区间至少需要两个实际交易日');
    const requiredBars = Math.max(strategy.emaSlow + 1, 21);
    if (bars.length < requiredBars) {
      throw new BadRequestException(
        `数据不足，至少需要 ${requiredBars} 个交易日（当前 ${bars.length} 个，含预热 ${warmupCount} 个）`,
      );
    }

    const engineCosts = { ...DEFAULT_ENGINE_COSTS, ...costs };
    const options: EngineOptions = {
      executionMode,
      costs: engineCosts,
      tradeStartDate: input.startDate,
      tradeEndDate: input.endDate,
    };
    const result: EngineResult = runBacktest(
      bars,
      engineParams,
      initialCapital,
      options,
    );

    if (result.equityCurve.length !== mainCount) {
      throw new BadRequestException('回测未覆盖完整交易区间，请核对行情日期');
    }
    const datasetInfo = context
      ? { ...context.dataset, checksum: checksumBars(bars) }
      : await this.dataImportService.getDatasetInfo(symbol, bars);
    const warnings: string[] = [...result.warnings];
    if (isSyntheticData(symbol, datasetInfo.source)) {
      warnings.push('合成数据（Synthetic Data — For Functional Testing Only），不代表真实市场表现');
    }
    if (datasetInfo.adjustmentMethod === 'mixed' || datasetInfo.source === 'mixed') {
      throw new BadRequestException('历史行情混用了不同来源或复权方式，请先从同一来源完整下载');
    }
    if (datasetInfo.source === 'polygon' && datasetInfo.adjustmentMethod === 'total_return') {
      datasetInfo.adjustmentMethod = 'split_adjusted';
      warnings.push('旧版 Polygon 行情仅按拆股复权，请重新下载以更新标签');
    }
    if (warmupCount < warmupNeeded) {
      warnings.push(
        `预热数据不足：指标需要 ${warmupNeeded} 个交易日预热，当前仅有 ${warmupCount} 个`,
      );
    }
    const executionAssumptions = buildExecutionAssumptions(
      executionMode,
      warmupCount,
      costs,
      paramsSnapshot.stopPctMin,
      paramsSnapshot.stopPctMax,
    );

    const makeDetail = () => this.buildTransientDetail({
      strategy, symbol, initialCapital, paramsSnapshot, executionMode, costs,
      executionAssumptions, datasetInfo, warnings, result,
    });
    if (input.persist === false) return makeDetail();

    const id = randomUUID();
    const row: typeof backtestRun.$inferInsert = {
      id,
      strategyId: strategy.id,
      strategyName: strategy.name,
      symbol,
      startDate: result.equityCurve[0].date,
      endDate: result.equityCurve[result.equityCurve.length - 1].date,
      initialCapital: String(initialCapital),
      finalEquity: String(result.finalEquity),
      totalReturnPct: String(result.totalReturnPct),
      winRate: String(result.winRate),
      avgWinPct: String(result.avgWinPct),
      avgLossPct: String(result.avgLossPct),
      profitFactor: String(
        typeof result.profitFactor === 'number' ? result.profitFactor : 0,
      ),
      sharpeRatio: String(
        typeof result.sharpeRatio === 'number' ? result.sharpeRatio : 0,
      ),
      maxDrawdownPct: String(result.maxDrawdownPct),
      totalTrades: result.totalTrades,
      status: 'completed',
      equityCurve: result.equityCurve,
      paramsSnapshot,
      engineVersion: CURRENT_ENGINE_VERSION,
      strategyVersion: strategy.version ?? STRATEGY_VERSION,
      executionMode,
      costAssumptions: costs,
      executionAssumptions,
      metrics: result.metrics,
      grossProfit: String(result.metrics.grossProfit),
      netProfit: String(result.metrics.netProfit),
      totalCommission: String(result.metrics.totalCommission),
      totalSlippage: String(result.metrics.totalSlippage),
      totalBorrowCost: String(result.metrics.totalBorrowCost),
      totalCosts: String(result.metrics.totalCosts),
      grossReturnPct: String(result.metrics.grossReturnPct),
      netReturnPct: String(result.metrics.netReturnPct),
      dataSource: datasetInfo.source,
      adjustmentMethod: datasetInfo.adjustmentMethod,
      datasetChecksum: datasetInfo.checksum,
      warmupBars: warmupCount,
      warnings,
    };

    const tradeValues = result.trades.map((t) => ({
      runId: id,
      entryDate: t.entryDate,
      exitDate: t.exitDate,
      entryPrice: String(t.entryPrice),
      exitPrice: String(t.exitPrice),
      direction: t.direction,
      quantity: String(t.quantity),
      pnl: String(t.pnl),
      returnPct: String(t.returnPct),
      rMultiple: String(t.rMultiple),
      exitReason: t.exitReason,
    }));
    if (context) {
      context.batch.runs.push(row);
      context.batch.trades.push(...tradeValues);
      return { ...makeDetail(), id };
    }
    await this.db.transaction(async (tx) => {
      await saveBatch(tx, { runs: [row], trades: tradeValues });
    });
    return this.getDetail(id);
  }

  private buildTransientDetail(args: {
    strategy: Strategy;
    symbol: string;
    initialCapital: number;
    paramsSnapshot: BacktestParamsSnapshot;
    executionMode: ExecutionMode;
    costs: EngineCostAssumptions;
    executionAssumptions: ExecutionAssumptions;
    datasetInfo: { source: string; adjustmentMethod: string; checksum: string; isSynthetic: boolean };
    warnings: string[];
    result: EngineResult;
  }): BacktestRunDetail {
    const { result } = args;
    const trades: BacktestTrade[] = result.trades.map(
      (t, index: number): BacktestTrade => ({
        id: `transient-${index}`,
        entryDate: t.entryDate,
        exitDate: t.exitDate,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        direction: t.direction,
        quantity: t.quantity,
        pnl: t.pnl,
        returnPct: t.returnPct,
        rMultiple: t.rMultiple,
        exitReason: t.exitReason,
      }),
    );
    const sumTradePnl = round2(
      trades.reduce((acc: number, t: BacktestTrade) => acc + t.pnl, 0),
    );
    const difference = round2(
      result.finalEquity - args.initialCapital - sumTradePnl,
    );
    return {
      id: 'transient',
      strategyId: args.strategy.id,
      strategyName: args.strategy.name,
      symbol: args.symbol,
      startDate: args.result.equityCurve[0]?.date ?? '',
      endDate:
        args.result.equityCurve[args.result.equityCurve.length - 1]?.date ?? '',
      initialCapital: args.initialCapital,
      finalEquity: result.finalEquity,
      totalReturnPct: result.totalReturnPct,
      winRate: result.winRate,
      avgWinPct: result.avgWinPct,
      avgLossPct: result.avgLossPct,
      profitFactor: result.profitFactor,
      sharpeRatio: result.sharpeRatio,
      maxDrawdownPct: result.maxDrawdownPct,
      totalTrades: result.totalTrades,
      status: 'completed',
      engineVersion: CURRENT_ENGINE_VERSION,
      strategyVersion: args.strategy.version ?? STRATEGY_VERSION,
      executionMode: args.executionMode,
      createdAt: new Date().toISOString(),
      errorMessage: null,
      equityCurve: result.equityCurve,
      paramsSnapshot: args.paramsSnapshot,
      trades,
      metrics: result.metrics,
      costAssumptions: args.costs,
      executionAssumptions: args.executionAssumptions,
      dataSource: args.datasetInfo.source,
      adjustmentMethod: args.datasetInfo.adjustmentMethod,
      datasetChecksum: args.datasetInfo.checksum,
      warmupBars: args.executionAssumptions.warmupBars,
      warnings: args.warnings,
      grossProfit: result.metrics.grossProfit,
      netProfit: result.metrics.netProfit,
      totalCommission: result.metrics.totalCommission,
      totalSlippage: result.metrics.totalSlippage,
      totalBorrowCost: result.metrics.totalBorrowCost,
      totalCosts: result.metrics.totalCosts,
      grossReturnPct: result.metrics.grossReturnPct,
      netReturnPct: result.metrics.netReturnPct,
      accounting: {
        sumTradePnl,
        difference,
        reconciled: Math.abs(difference) <= Math.max(0.05, trades.length * 0.01),
      },
    };
  }

  async list(): Promise<BacktestRunSummary[]> {
    const rows: RunRow[] = await this.db
      .select()
      .from(backtestRun)
      .orderBy(desc(backtestRun.createdAt))
      .limit(50);
    return rows.map(mapRunSummary);
  }

  async getDetail(id: string): Promise<BacktestRunDetail> {
    const rows: RunRow[] = await this.db
      .select()
      .from(backtestRun)
      .where(eq(backtestRun.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('回测记录不存在');
    }
    const runRow = rows[0];
    const tradeRows: TradeRow[] = await this.db
      .select()
      .from(backtestTrade)
      .where(eq(backtestTrade.runId, id))
      .orderBy(asc(backtestTrade.entryDate));
    const trades = tradeRows.map(mapTrade);
    const sumTradePnl = round2(
      trades.reduce((acc: number, t: BacktestTrade) => acc + t.pnl, 0),
    );
    const initialCapital = Number(runRow.initialCapital);
    const finalEquity = Number(runRow.finalEquity);
    const difference = round2(finalEquity - initialCapital - sumTradePnl);
    const perTradeTolerance = Math.max(0.05, trades.length * 0.01);
    const accounting: BacktestAccounting = {
      sumTradePnl,
      difference,
      reconciled: Math.abs(difference) <= perTradeTolerance,
    };
    return {
      ...mapRunSummary(runRow),
      errorMessage: runRow.errorMessage ?? null,
      equityCurve: parseEquityCurve(runRow.equityCurve),
      paramsSnapshot: parseParamsSnapshot(runRow.paramsSnapshot),
      trades,
      metrics: parseMetrics(runRow.metrics),
      costAssumptions: parseCostAssumptions(runRow.costAssumptions),
      executionAssumptions: parseExecutionAssumptions(runRow.executionAssumptions),
      dataSource: runRow.dataSource ?? '',
      adjustmentMethod: runRow.adjustmentMethod ?? '',
      datasetChecksum: runRow.datasetChecksum ?? '',
      warmupBars: runRow.warmupBars ?? 0,
      warnings: parseWarnings(runRow.warnings),
      grossProfit: Number(runRow.grossProfit ?? 0),
      netProfit: Number(runRow.netProfit ?? 0),
      totalCommission: Number(runRow.totalCommission ?? 0),
      totalSlippage: Number(runRow.totalSlippage ?? 0),
      totalBorrowCost: Number(runRow.totalBorrowCost ?? 0),
      totalCosts: Number(runRow.totalCosts ?? 0),
      grossReturnPct: Number(runRow.grossReturnPct ?? 0),
      netReturnPct: Number(runRow.netReturnPct ?? 0),
      accounting,
    };
  }

  async remove(id: string): Promise<void> {
    const existing = await this.db
      .select({ id: backtestRun.id })
      .from(backtestRun)
      .where(eq(backtestRun.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('回测记录不存在');
    }
    await this.db.delete(backtestTrade).where(eq(backtestTrade.runId, id));
    await this.db.delete(backtestRun).where(eq(backtestRun.id, id));
  }

  async compareBenchmarks(
    request: CompareBenchmarksRequest,
  ): Promise<CompareBenchmarksResponse> {
    const symbols = Array.from(
      new Set(request.symbols.map((s: string) => s.trim().toUpperCase()).filter(Boolean)),
    );
    if (symbols.length === 0) {
      throw new BadRequestException('请至少选择一个标的');
    }
    if (symbols.length > 20) {
      throw new BadRequestException('单次对比最多 20 个标的');
    }
    if (request.startDate > request.endDate) {
      throw new BadRequestException('开始日期不能晚于结束日期');
    }
    await this.strategiesService.get(request.strategyId);

    const warnings: string[] = [];
    const missing = new Set<string>();
    const loadPrices = async (symbol: string) => {
      const bars = await this.dataImportService.getBars(symbol, request.startDate, request.endDate, true);
      return new Map(bars.map(b => [b.tradeDate, b.close] as const));
    };
    const [spy, qqq] = await Promise.all([loadPrices('SPY'), loadPrices('QQQ')]);

    const rows: ComparisonRow[] = [];
    for (const symbol of symbols) {
      try {
        const detail = await this.execute({
          strategyId: request.strategyId,
          symbol,
          startDate: request.startDate,
          endDate: request.endDate,
          initialCapital: request.initialCapital,
          executionMode: request.executionMode,
          costs: request.costs,
          persist: request.persistRuns !== false,
        });
        const first = detail.equityCurve[0].date;
        const last = detail.equityCurve[detail.equityCurve.length - 1].date;
        const buyHold = endpointReturn(await loadPrices(symbol), first, last);
        if (buyHold === null) throw new BadRequestException('缺少买入持有区间端点价格');
        const compare = (ticker: string, prices: ReadonlyMap<string, number>) => {
          const ret = endpointReturn(prices, first, last);
          if (ret === null) {
            missing.add(ticker);
            warnings.push(`${symbol} 缺少 ${ticker} 在 ${first} 或 ${last} 的价格，无法比较`);
          }
          return ret;
        };
        const synthetic = isSyntheticData(symbol, detail.dataSource);
        rows.push({
          symbol,
          startDate: first,
          endDate: last,
          strategyReturnPct: detail.totalReturnPct,
          buyHoldReturnPct: buyHold,
          spyReturnPct: compare('SPY', spy),
          qqqReturnPct: compare('QQQ', qqq),
          cagrPct: detail.metrics?.cagrPct ?? null,
          maxDrawdownPct: detail.maxDrawdownPct,
          sharpeRatio: detail.sharpeRatio,
          profitFactor: detail.profitFactor,
          winRate: detail.winRate,
          avgRMultiple: detail.metrics?.avgRMultiple ?? 0,
          totalTrades: detail.totalTrades,
          totalCosts: detail.totalCosts,
          capitalExposurePct: detail.metrics?.capitalExposurePct ?? 0,
          timeInMarketPct: detail.metrics?.timeInMarketPct ?? 0,
          runId: request.persistRuns === false ? null : detail.id,
          dataSource: detail.dataSource,
          isSynthetic: synthetic,
          error: null,
        });
      } catch (error) {
        rows.push({
          symbol,
          startDate: request.startDate,
          endDate: request.endDate,
          strategyReturnPct: 0,
          buyHoldReturnPct: 0,
          spyReturnPct: null,
          qqqReturnPct: null,
          cagrPct: null,
          maxDrawdownPct: 0,
          sharpeRatio: null,
          profitFactor: null,
          winRate: 0,
          avgRMultiple: 0,
          totalTrades: 0,
          totalCosts: 0,
          capitalExposurePct: 0,
          timeInMarketPct: 0,
          runId: null,
          dataSource: '',
          isSynthetic: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      rows,
      benchmarkStartDate: request.startDate,
      benchmarkEndDate: request.endDate,
      missingBenchmarks: [...missing],
      warnings,
    };
  }
}
