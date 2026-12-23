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
import { BacktestService } from '@server/modules/backtest/backtest.service';
import { CreateRegressionDto } from './regression.dto';

type RunRow = typeof regressionRun.$inferSelect;
type ResultRow = typeof regressionResult.$inferSelect;

const MAX_RESULTS = 50;

interface WindowSpec {
  startIdx: number;
  endIdx: number;
  sample: 'in_sample' | 'out_of_sample';
}

function isWindowMode(value: string): value is RegressionWindowMode {
  return (REGRESSION_WINDOW_MODES as readonly string[]).includes(value);
}

function buildWindows(
  barCount: number,
  windowDays: number,
  stepDays: number,
  mode: RegressionWindowMode,
): WindowSpec[] {
  const out: WindowSpec[] = [];
  if (mode === 'rolling') {
    for (let start = 0; start + windowDays - 1 < barCount; start += stepDays) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
    }
  } else if (mode === 'non_overlapping') {
    for (let start = 0; start + windowDays - 1 < barCount; start += windowDays) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
    }
  } else if (mode === 'expanding') {
    for (let end = windowDays - 1; end < barCount; end += stepDays) {
      out.push({ startIdx: 0, endIdx: end, sample: 'in_sample' });
    }
  } else {
    const outLen = Math.max(1, stepDays);
    for (
      let start = 0;
      start + windowDays + outLen - 1 < barCount;
      start += outLen
    ) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
      out.push({
        startIdx: start + windowDays,
        endIdx: start + windowDays + outLen - 1,
        sample: 'out_of_sample',
      });
    }
  }
  return out;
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
    compoundedReturnPct: Number(obj.compoundedReturnPct ?? 0),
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

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

function mapResult(row: ResultRow): RegressionResultItem {
  return {
    id: row.id,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    backtestRunId: row.backtestRunId ?? null,
    totalReturnPct: Number(row.totalReturnPct),
    winRate: Number(row.winRate),
    sharpeRatio: Number(row.sharpeRatio),
    maxDrawdownPct: Number(row.maxDrawdownPct),
    totalTrades: row.totalTrades,
    sample: row.sample ?? 'in_sample',
    avgRMultiple: Number(row.avgRMultiple ?? 0),
    profitFactor: parseMetricColumn(row.profitFactor ?? 0),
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
    const windows = buildWindows(bars.length, dto.windowDays, dto.stepDays, windowMode);
    if (windows.length === 0) {
      throw new BadRequestException('无法生成有效的回测窗口，请调整窗口或步长');
    }
    if (windows.length > MAX_RESULTS) {
      throw new BadRequestException(
        `窗口数量过多（${windows.length} 个），请增大步长或缩短窗口`,
      );
    }

    const warmupBars = Math.max(
      strategy.emaSlow + 1,
      21,
      strategy.params.anchorLookback ?? 20,
    );
    const insertedRuns = await this.db
      .insert(regressionRun)
      .values({
        strategyId: strategy.id,
        strategyName: strategy.name,
        symbol,
        windowDays: dto.windowDays,
        stepDays: dto.stepDays,
        status: 'completed',
        windowMode,
        engineVersion: CURRENT_ENGINE_VERSION,
        warmupBars,
        config: {
          windowMode,
          windowDays: dto.windowDays,
          stepDays: dto.stepDays,
          executionMode: dto.executionMode ?? 'next_open',
        },
      })
      .returning();
    const runRow: RunRow = insertedRuns[0];

    const resultValues: (typeof regressionResult.$inferInsert)[] = [];
    const returns: { sample: string; returnPct: number; sharpe: number }[] = [];
    for (const win of windows) {
      const windowStart = bars[win.startIdx].tradeDate;
      const windowEnd = bars[win.endIdx].tradeDate;
      const detail = await this.backtestService.execute({
        strategyId: strategy.id,
        symbol,
        startDate: windowStart,
        endDate: windowEnd,
        initialCapital: dto.initialCapital,
        executionMode: dto.executionMode,
        costs: dto.costs,
      });
      resultValues.push({
        regressionId: runRow.id,
        windowStart,
        windowEnd,
        backtestRunId: detail.id,
        totalReturnPct: String(detail.totalReturnPct),
        winRate: String(detail.winRate),
        sharpeRatio: String(
          typeof detail.sharpeRatio === 'number' ? detail.sharpeRatio : 0,
        ),
        maxDrawdownPct: String(detail.maxDrawdownPct),
        totalTrades: detail.totalTrades,
        sample: win.sample,
        avgRMultiple: String(detail.metrics?.avgRMultiple ?? 0),
        profitFactor:
          typeof detail.profitFactor === 'number'
            ? String(detail.profitFactor)
            : detail.profitFactor === 'Infinity'
              ? '999'
              : '0',
        totalCosts: String(detail.totalCosts),
      });
      returns.push({
        sample: win.sample,
        returnPct: detail.totalReturnPct,
        sharpe: typeof detail.sharpeRatio === 'number' ? detail.sharpeRatio : 0,
      });
    }

    const resultRows: ResultRow[] = await this.db
      .insert(regressionResult)
      .values(resultValues)
      .returning();

    const sorted = [...returns].sort((a, b) => a.returnPct - b.returnPct);
    const avg =
      returns.length > 0
        ? returns.reduce((acc, r) => acc + r.returnPct, 0) / returns.length
        : 0;
    const median =
      sorted.length === 0
        ? 0
        : sorted.length % 2 === 1
          ? sorted[Math.floor(sorted.length / 2)].returnPct
          : (sorted[sorted.length / 2 - 1].returnPct +
              sorted[sorted.length / 2].returnPct) /
            2;
    let compounded = 1;
    for (const r of returns) {
      compounded *= 1 + r.returnPct / 100;
    }
    const positiveRate =
      returns.length > 0
        ? (returns.filter((r) => r.returnPct > 0).length / returns.length) * 100
        : 0;
    const avgSharpe =
      returns.length > 0
        ? returns.reduce((acc, r) => acc + r.sharpe, 0) / returns.length
        : 0;
    const inSample = returns.filter((r) => r.sample === 'in_sample');
    const outOfSample = returns.filter((r) => r.sample === 'out_of_sample');
    const overlapping =
      windowMode === 'expanding' ||
      (windowMode === 'rolling' && dto.stepDays < dto.windowDays);
    const note = overlapping
      ? '窗口互相重叠，算术平均窗口收益不等于组合复利收益；复利值仅作复利示意，不应视为独立样本'
      : '各窗口互不重叠，复利值等于按时间顺序逐窗口串行的组合收益';
    const summary: RegressionSummary = {
      windowCount: returns.length,
      overlapping,
      avgWindowReturnPct: round2(avg),
      medianWindowReturnPct: round2(median),
      compoundedReturnPct: round2((compounded - 1) * 100),
      positiveWindowRate: round2(positiveRate),
      avgWindowSharpeRatio: round2(avgSharpe),
      inSampleAvgReturnPct:
        inSample.length > 0
          ? round2(
              inSample.reduce((acc, r) => acc + r.returnPct, 0) / inSample.length,
            )
          : null,
      outOfSampleAvgReturnPct:
        outOfSample.length > 0
          ? round2(
              outOfSample.reduce((acc, r) => acc + r.returnPct, 0) /
                outOfSample.length,
            )
          : null,
      note,
    };
    await this.db
      .update(regressionRun)
      .set({ summary, updatedAt: new Date() })
      .where(eq(regressionRun.id, runRow.id));

    return {
      ...mapRunSummary({ ...runRow, summary }, resultRows.length),
      errorMessage: runRow.errorMessage ?? null,
      results: resultRows
        .map(mapResult)
        .sort((a, b) => (a.windowStart < b.windowStart ? -1 : 1)),
    };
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
    return {
      ...mapRunSummary(runRow, resultRows.length),
      errorMessage: runRow.errorMessage ?? null,
      results: resultRows.map(mapResult),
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
