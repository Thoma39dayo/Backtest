import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, desc, eq } from 'drizzle-orm';
import { backtestRun, backtestTrade } from '@server/database/schema';
import type {
  BacktestParamsSnapshot,
  BacktestRunDetail,
  BacktestRunSummary,
  BacktestTrade,
  EquityPoint,
  Strategy,
} from '@shared/api.interface';
import { StrategiesService } from '@server/modules/strategies/strategies.service';
import { DataImportService } from '@server/modules/data-import/data-import.service';
import { runBacktest, type EngineParams, type EngineResult } from './backtest-engine';

type RunRow = typeof backtestRun.$inferSelect;
type TradeRow = typeof backtestTrade.$inferSelect;

export interface ExecuteBacktestInput {
  strategyId: string;
  symbol: string;
  startDate: string;
  endDate: string;
  initialCapital?: number;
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
    const keys: (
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
      | 'emaConvergePct'
    )[] = [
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

function mapRunSummary(row: RunRow): BacktestRunSummary {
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
    profitFactor: Number(row.profitFactor),
    sharpeRatio: Number(row.sharpeRatio),
    maxDrawdownPct: Number(row.maxDrawdownPct),
    totalTrades: row.totalTrades,
    status: row.status,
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

@Injectable()
export class BacktestService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly strategiesService: StrategiesService,
    private readonly dataImportService: DataImportService,
  ) {}

  async execute(input: ExecuteBacktestInput): Promise<BacktestRunDetail> {
    if (input.startDate > input.endDate) {
      throw new BadRequestException('开始日期不能晚于结束日期');
    }
    const strategy: Strategy = await this.strategiesService.get(input.strategyId);
    const symbol = input.symbol.trim().toUpperCase();
    const bars = await this.dataImportService.getBars(
      symbol,
      input.startDate,
      input.endDate,
    );
    if (bars.length === 0) {
      throw new BadRequestException('该区间没有行情数据，请先在数据管理中导入');
    }
    const requiredBars = Math.max(strategy.emaSlow + 1, 21);
    if (bars.length < requiredBars) {
      throw new BadRequestException(
        `数据不足，至少需要 ${requiredBars} 个交易日（当前 ${bars.length} 个）`,
      );
    }

    const paramsSnapshot: BacktestParamsSnapshot = toEngineParams(strategy);
    const engineParams: EngineParams = { ...paramsSnapshot };
    const initialCapital = input.initialCapital ?? 100000;
    const result: EngineResult = runBacktest(bars, engineParams, initialCapital);

    const inserted = await this.db
      .insert(backtestRun)
      .values({
        strategyId: strategy.id,
        strategyName: strategy.name,
        symbol,
        startDate: bars[0].tradeDate,
        endDate: bars[bars.length - 1].tradeDate,
        initialCapital: String(initialCapital),
        finalEquity: String(result.finalEquity),
        totalReturnPct: String(result.totalReturnPct),
        winRate: String(result.winRate),
        avgWinPct: String(result.avgWinPct),
        avgLossPct: String(result.avgLossPct),
        profitFactor: String(result.profitFactor),
        sharpeRatio: String(result.sharpeRatio),
        maxDrawdownPct: String(result.maxDrawdownPct),
        totalTrades: result.totalTrades,
        status: 'completed',
        equityCurve: result.equityCurve,
        paramsSnapshot,
      })
      .returning();
    const runRow: RunRow = inserted[0];

    const tradeValues = result.trades.map((t) => ({
      runId: runRow.id,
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
    let tradeRows: TradeRow[] = [];
    if (tradeValues.length > 0) {
      tradeRows = await this.db
        .insert(backtestTrade)
        .values(tradeValues)
        .returning();
    }

    return {
      ...mapRunSummary(runRow),
      errorMessage: runRow.errorMessage ?? null,
      equityCurve: parseEquityCurve(runRow.equityCurve),
      paramsSnapshot: parseParamsSnapshot(runRow.paramsSnapshot),
      trades: tradeRows.map(mapTrade),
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
    return {
      ...mapRunSummary(runRow),
      errorMessage: runRow.errorMessage ?? null,
      equityCurve: parseEquityCurve(runRow.equityCurve),
      paramsSnapshot: parseParamsSnapshot(runRow.paramsSnapshot),
      trades: tradeRows.map(mapTrade),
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
}
