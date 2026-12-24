import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { regressionResult, regressionRun } from '@server/database/schema';
import {
  CURRENT_ENGINE_VERSION,
  REGRESSION_WINDOW_MODES,
  type MetricValue,
  type RegressionResultItem,
  type RegressionRunDetail,
  type RegressionRunSummary,
  type RegressionSummary,
  type RegressionWindowMode,
  type Strategy,
} from '@shared/api.interface';
import { StrategiesService } from '@server/modules/strategies/strategies.service';
import { DataImportService } from '@server/modules/data-import/data-import.service';
import { buildWindows, MAX_RESULTS, summarize, type Observation } from './regression-math';
import { BacktestService, sanitizeCosts, saveBatch, type BacktestBatch } from '@server/modules/backtest/backtest.service';
import { CreateRegressionDto } from './regression.dto';

type RunRow = typeof regressionRun.$inferSelect;
type ResultRow = typeof regressionResult.$inferSelect;

type WindowMetrics = Record<string, Pick<RegressionResultItem, 'sharpeRatio' | 'profitFactor'>>;

function isWindowMode(value: string): value is RegressionWindowMode {
  return (REGRESSION_WINDOW_MODES as readonly string[]).includes(value);
}

function parseSummary(raw: unknown): RegressionSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.windowCount !== 'number') return null;
  return {
    windowCount: obj.windowCount,
    overlapping: Boolean(obj.overlapping),
    avgWindowReturnPct: Number(obj.avgWindowReturnPct ?? 0),
    medianWindowReturnPct: Number(obj.medianWindowReturnPct ?? 0),
    compoundedReturnPct: typeof obj.compoundedReturnPct === 'number' ? obj.compoundedReturnPct : null,
    positiveWindowRate: Number(obj.positiveWindowRate ?? 0),
    avgWindowSharpeRatio:
      obj.avgWindowSharpeRatio === 'Infinity' ||
      obj.avgWindowSharpeRatio === null ||
      typeof obj.avgWindowSharpeRatio === 'number'
        ? (obj.avgWindowSharpeRatio as MetricValue)
        : null,
    inSampleAvgReturnPct:
      obj.inSampleAvgReturnPct === null || obj.inSampleAvgReturnPct === undefined
        ? null
        : Number(obj.inSampleAvgReturnPct),
    outOfSampleAvgReturnPct:
      obj.outOfSampleAvgReturnPct === null ||
      obj.outOfSampleAvgReturnPct === undefined
        ? null
        : Number(obj.outOfSampleAvgReturnPct),
    note: String(obj.note ?? ''),
  };
}

function mapRunSummary(
  row: RunRow,
  resultCount: number,
): RegressionRunSummary {
  const mode = isWindowMode(row.windowMode) ? row.windowMode : 'rolling';
  return {
    id: row.id,
    strategyId: row.strategyId,
    strategyName: row.strategyName,
    symbol: row.symbol,
    windowDays: row.windowDays,
    stepDays: row.stepDays,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    resultCount,
    windowMode: mode,
    engineVersion: row.engineVersion ?? '1.0',
    summary: parseSummary(row.summary),
  };
}

function parseMetricColumn(raw: string | number): MetricValue {
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  if (value >= 999) return 'Infinity';
  return value;
}

function mapResult(row: ResultRow, metrics: WindowMetrics): RegressionResultItem {
  const exact = row.backtestRunId ? metrics[row.backtestRunId] : undefined;
  return {
    id: row.id,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    backtestRunId: row.backtestRunId ?? null,
    totalReturnPct: Number(row.totalReturnPct),
    winRate: Number(row.winRate),
    sharpeRatio: exact ? exact.sharpeRatio : row.totalTrades ? Number(row.sharpeRatio) : null,
    maxDrawdownPct: Number(row.maxDrawdownPct),
    totalTrades: row.totalTrades,
    sample: row.sample ?? 'in_sample',
    avgRMultiple: Number(row.avgRMultiple ?? 0),
    profitFactor: exact ? exact.profitFactor : row.totalTrades ? parseMetricColumn(row.profitFactor) : null,
    totalCosts: Number(row.totalCosts ?? 0),
  };
}

@Injectable()
export class RegressionService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly strategiesService: StrategiesService,
    private readonly dataImportService: DataImportService,
    private readonly backtestService: BacktestService,
  ) {}

  async create(dto: CreateRegressionDto): Promise<RegressionRunDetail> {
    const strategy: Strategy = await this.strategiesService.get(dto.strategyId);
    const symbol = dto.symbol.trim().toUpperCase();
    const windowMode: RegressionWindowMode = isWindowMode(dto.windowMode ?? '')
      ? (dto.windowMode as RegressionWindowMode)
      : 'rolling';
    const requiredBars = Math.max(strategy.emaSlow + 1, 21);
    if (dto.windowDays < requiredBars) {
      throw new BadRequestException(
        `窗口天数不能小于 ${requiredBars}（受最长均线周期限制）`,
      );
    }
    const bars = await this.dataImportService.getBars(symbol);
    if (bars.length < dto.windowDays) {
      throw new BadRequestException(
        `行情数据不足，至少需要 ${dto.windowDays} 个交易日（当前 ${bars.length} 个）`,
      );
    }
    if (windowMode === 'walk_forward' && dto.stepDays < 2) {
      throw new BadRequestException('前进分析的样本外窗口至少需要两个交易日');
    }
    const windows = buildWindows(bars.length, dto.windowDays, dto.stepDays, windowMode);
    if (windows.length === 0) {
      throw new BadRequestException('无法生成有效的回测窗口，请调整窗口或步长');
    }
    if (windows.length > MAX_RESULTS) {
      throw new BadRequestException(
        `窗口数量过多（${windows.length} 个），上限为 ${MAX_RESULTS} 个，请增大步长或窗口`,
      );
    }

    const warmupBars = Math.max(
      strategy.emaSlow + 1,
      21,
      strategy.params.anchorLookback ?? 20,
    );
    const dataset = await this.dataImportService.getDatasetInfo(symbol, bars);
    const costs = sanitizeCosts(dto.costs);
    const config = {
      windowMode, windowDays: dto.windowDays, stepDays: dto.stepDays,
      executionMode: dto.executionMode ?? 'next_open',
      initialCapital: dto.initialCapital ?? 100000,
      strategyVersion: strategy.version, datasetChecksum: dataset.checksum, costs,
    };
    const [runRow] = await this.db.insert(regressionRun).values({
      strategyId: strategy.id,
      strategyName: strategy.name,
      symbol,
      windowDays: dto.windowDays,
      stepDays: dto.stepDays,
      status: 'running',
      windowMode,
      engineVersion: CURRENT_ENGINE_VERSION,
      warmupBars,
      config,
    }).returning();

    try {
      const resultValues: (typeof regressionResult.$inferInsert)[] = [];
      const observations: Observation[] = [];
      const batch: BacktestBatch = { runs: [], trades: [] };
      const metrics: WindowMetrics = {};
      for (const win of windows) {
        const windowStart = bars[win.startIdx].tradeDate;
        const windowEnd = bars[win.endIdx].tradeDate;
        const warmupCount = Math.min(win.startIdx, warmupBars);
        const detail = await this.backtestService.execute({
          strategyId: strategy.id, symbol, startDate: windowStart, endDate: windowEnd,
          initialCapital: config.initialCapital, executionMode: dto.executionMode, costs,
        }, {
          strategy, dataset, batch, warmupCount,
          mainCount: win.endIdx - win.startIdx + 1,
          bars: bars.slice(win.startIdx - warmupCount, win.endIdx + 1),
        });
        // Existing numeric columns are NOT NULL. Preserve the exact JSON values
        // separately, including null, real values >=999 and infinite profit factors.
        metrics[detail.id] = { sharpeRatio: detail.sharpeRatio, profitFactor: detail.profitFactor };
        resultValues.push({
          regressionId: runRow.id, windowStart, windowEnd, backtestRunId: detail.id,
          totalReturnPct: String(detail.totalReturnPct),
          winRate: String(detail.winRate),
          sharpeRatio: String(typeof detail.sharpeRatio === 'number' ? detail.sharpeRatio : 0),
          maxDrawdownPct: String(detail.maxDrawdownPct),
          totalTrades: detail.totalTrades,
          sample: win.sample,
          avgRMultiple: String(detail.metrics?.avgRMultiple ?? 0),
          profitFactor: String(typeof detail.profitFactor === 'number' ? detail.profitFactor : 0),
          totalCosts: String(detail.totalCosts),
        });
        observations.push({
          ...win, returnPct: (detail.finalEquity / detail.initialCapital - 1) * 100,
          sharpe: detail.sharpeRatio,
        });
      }
      const summary = summarize(observations, windowMode);
      await this.db.transaction(async tx => {
        await saveBatch(tx, batch);
        await tx.insert(regressionResult).values(resultValues);
        const updated = await tx.update(regressionRun)
          .set({ summary: { ...summary, metrics }, status: 'completed', updatedAt: new Date() })
          .where(eq(regressionRun.id, runRow.id)).returning({ id: regressionRun.id });
        if (!updated.length) throw new NotFoundException('回归记录已移除');
      });
    } catch (error) {
      await this.db.update(regressionRun).set({
        status: 'failed', updatedAt: new Date(),
        errorMessage: error instanceof BadRequestException ? error.message : '计算或保存失败，请检查参数及行情后重试',
      }).where(eq(regressionRun.id, runRow.id));
      throw error;
    }
    return this.getDetail(runRow.id);
  }

  async list(): Promise<RegressionRunSummary[]> {
    const rows: RunRow[] = await this.db
      .select()
      .from(regressionRun)
      .orderBy(desc(regressionRun.createdAt))
      .limit(50);
    const countMap = new Map<string, number>();
    if (rows.length > 0) {
      const ids = rows.map((r: RunRow) => r.id);
      const counts = await this.db
        .select({ regressionId: regressionResult.regressionId })
        .from(regressionResult)
        .where(inArray(regressionResult.regressionId, ids));
      for (const c of counts) {
        countMap.set(c.regressionId, (countMap.get(c.regressionId) ?? 0) + 1);
      }
    }
    return rows.map((r: RunRow) => mapRunSummary(r, countMap.get(r.id) ?? 0));
  }

  async getDetail(id: string): Promise<RegressionRunDetail> {
    const rows: RunRow[] = await this.db
      .select()
      .from(regressionRun)
      .where(eq(regressionRun.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('回归测试记录不存在');
    }
    const runRow = rows[0];
    const resultRows: ResultRow[] = await this.db
      .select()
      .from(regressionResult)
      .where(eq(regressionResult.regressionId, id))
      .orderBy(asc(regressionResult.windowStart));
    const metrics = (runRow.summary as { metrics?: WindowMetrics } | null)?.metrics ?? {};
    return {
      ...mapRunSummary(runRow, resultRows.length),
      errorMessage: runRow.errorMessage ?? null,
      results: resultRows.map(row => mapResult(row, metrics)),
    };
  }

  async remove(id: string): Promise<void> {
    const existing = await this.db
      .select({ id: regressionRun.id })
      .from(regressionRun)
      .where(eq(regressionRun.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('回归测试记录不存在');
    }
    await this.db
      .delete(regressionResult)
      .where(eq(regressionResult.regressionId, id));
    await this.db.delete(regressionRun).where(eq(regressionRun.id, id));
  }
}
