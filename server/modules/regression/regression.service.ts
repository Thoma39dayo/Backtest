import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { regressionResult, regressionRun } from '@server/database/schema';
import type {
  RegressionResultItem,
  RegressionRunDetail,
  RegressionRunSummary,
  Strategy,
} from '@shared/api.interface';
import { StrategiesService } from '@server/modules/strategies/strategies.service';
import { DataImportService } from '@server/modules/data-import/data-import.service';
import { BacktestService } from '@server/modules/backtest/backtest.service';
import { CreateRegressionDto } from './regression.dto';

type RunRow = typeof regressionRun.$inferSelect;
type ResultRow = typeof regressionResult.$inferSelect;

const MAX_WINDOWS = 50;

function mapRunSummary(row: RunRow, resultCount: number): RegressionRunSummary {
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
  };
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

    const windows: { startIdx: number; endIdx: number }[] = [];
    let start = 0;
    while (start + dto.windowDays - 1 < bars.length) {
      windows.push({ startIdx: start, endIdx: start + dto.windowDays - 1 });
      start += dto.stepDays;
    }
    if (windows.length === 0) {
      throw new BadRequestException('无法生成有效的回测窗口，请调整窗口或步长');
    }
    if (windows.length > MAX_WINDOWS) {
      throw new BadRequestException(
        `窗口数量过多（${windows.length} 个），请增大步长或缩短窗口`,
      );
    }

    const insertedRuns = await this.db
      .insert(regressionRun)
      .values({
        strategyId: strategy.id,
        strategyName: strategy.name,
        symbol,
        windowDays: dto.windowDays,
        stepDays: dto.stepDays,
        status: 'completed',
      })
      .returning();
    const runRow: RunRow = insertedRuns[0];

    const resultValues: (typeof regressionResult.$inferInsert)[] = [];
    for (const win of windows) {
      const windowStart = bars[win.startIdx].tradeDate;
      const windowEnd = bars[win.endIdx].tradeDate;
      const detail = await this.backtestService.execute({
        strategyId: strategy.id,
        symbol,
        startDate: windowStart,
        endDate: windowEnd,
        initialCapital: dto.initialCapital,
      });
      resultValues.push({
        regressionId: runRow.id,
        windowStart,
        windowEnd,
        backtestRunId: detail.id,
        totalReturnPct: String(detail.totalReturnPct),
        winRate: String(detail.winRate),
        sharpeRatio: String(detail.sharpeRatio),
        maxDrawdownPct: String(detail.maxDrawdownPct),
        totalTrades: detail.totalTrades,
      });
    }

    const resultRows: ResultRow[] = await this.db
      .insert(regressionResult)
      .values(resultValues)
      .returning();

    return {
      ...mapRunSummary(runRow, resultRows.length),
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
