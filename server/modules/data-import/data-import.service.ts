import { createHash } from 'node:crypto';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, count, desc, eq, gte, lt, lte, max, min, sql } from 'drizzle-orm';
import { marketDataMeta, priceData } from '@server/database/schema';
import {
  SYNTHETIC_DATA_SOURCE,
  type CompletenessReport,
  type ImportPriceDataResponse,
  type StoredPriceBar,
  type SymbolSummary,
} from '@shared/api.interface';
import { ImportPriceDataDto } from './data-import.dto';
import { getUsTradingDays } from './trading-calendar';

export interface BarSeriesRow {
  tradeDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BarsWithWarmup {
  bars: BarSeriesRow[];
  warmupCount: number;
  mainCount: number;
}

export interface DatasetInfo {
  source: string;
  adjustmentMethod: string;
  checksum: string;
  isSynthetic: boolean;
}

const SYNTHETIC_SYMBOLS: string[] = ['DEMO', 'DEMO-DOWN'];

export function isSyntheticData(symbol: string, dataSource?: string | null): boolean {
  return (
    dataSource === SYNTHETIC_DATA_SOURCE ||
    SYNTHETIC_SYMBOLS.includes(symbol.trim().toUpperCase())
  );
}

export function checksumBars(bars: BarSeriesRow[]): string {
  const hash = createHash('sha256');
  for (const b of bars) {
    hash.update(
      `${b.tradeDate}|${b.open}|${b.high}|${b.low}|${b.close}|${b.volume};`,
    );
  }
  return hash.digest('hex').slice(0, 40);
}

export function isValidOhlc(bar: {
  open: number;
  high: number;
  low: number;
  close: number;
}): boolean {
  if (!(bar.open > 0 && bar.high > 0 && bar.low > 0 && bar.close > 0)) return false;
  const eps = 1e-6;
  if (bar.high + eps < Math.max(bar.open, bar.close)) return false;
  if (bar.low - eps > Math.min(bar.open, bar.close)) return false;
  if (bar.low - eps > bar.high) return false;
  return true;
}

interface RawPriceRow {
  tradeDate: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: number;
  adjustedClose: string | null;
}

function toAdjustedBar(row: RawPriceRow, useAdjusted: boolean): BarSeriesRow {
  const rawOpen = Number(row.open);
  const rawHigh = Number(row.high);
  const rawLow = Number(row.low);
  const rawClose = Number(row.close);
  const adjusted = row.adjustedClose === null ? null : Number(row.adjustedClose);
  if (useAdjusted && adjusted !== null && adjusted > 0 && rawClose > 0) {
    const factor = adjusted / rawClose;
    return {
      tradeDate: row.tradeDate,
      open: rawOpen * factor,
      high: rawHigh * factor,
      low: rawLow * factor,
      close: adjusted,
      volume: Number(row.volume),
    };
  }
  return {
    tradeDate: row.tradeDate,
    open: rawOpen,
    high: rawHigh,
    low: rawLow,
    close: rawClose,
    volume: Number(row.volume),
  };
}

@Injectable()
export class DataImportService {
  constructor(@Inject(PG_DATABASE) private readonly db: PostgresJsDatabase) {}

  async listSymbols(): Promise<SymbolSummary[]> {
    const groups = await this.db
      .select({
        symbol: priceData.symbol,
        barCount: count(),
        startDate: min(priceData.tradeDate),
        endDate: max(priceData.tradeDate),
        dataSource: min(priceData.dataSource),
        adjustmentMethod: min(priceData.adjustmentMethod),
      })
      .from(priceData)
      .groupBy(priceData.symbol)
      .orderBy(asc(priceData.symbol));

    const rawLast: unknown = await this.db.execute(sql`
      SELECT DISTINCT ON (symbol) symbol, close::float AS close
      FROM price_data
      ORDER BY symbol, trade_date DESC
    `);
    const lastMap = new Map<string, number>();
    if (Array.isArray(rawLast)) {
      for (const item of rawLast) {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          if (typeof obj.symbol === 'string' && obj.close != null) {
            lastMap.set(obj.symbol, Number(obj.close));
          }
        }
      }
    }

    return groups.map((g) => {
      const source = g.dataSource ?? 'CSV';
      return {
        symbol: g.symbol,
        barCount: Number(g.barCount),
        startDate: g.startDate ?? '',
        endDate: g.endDate ?? '',
        lastClose: lastMap.get(g.symbol) ?? 0,
        dataSource: source,
        adjustmentMethod: g.adjustmentMethod ?? 'raw',
        isSynthetic: isSyntheticData(g.symbol, source),
      };
    });
  }

  async importSymbol(dto: ImportPriceDataDto): Promise<ImportPriceDataResponse> {
    const symbol = dto.symbol.trim().toUpperCase();
    const deduped = new Map<string, ImportPriceDataDto['rows'][number]>();
    let invalid = 0;
    for (const row of dto.rows) {
      if (!isValidOhlc(row)) {
        invalid += 1;
        continue;
      }
      deduped.set(row.tradeDate, row);
    }
    const rows = Array.from(deduped.values()).sort((a, b) =>
      a.tradeDate < b.tradeDate ? -1 : 1,
    );
    if (rows.length === 0) {
      throw new BadRequestException('没有通过校验的行情数据（检查 OHLC 关系与正值）');
    }

    const chunkSize = 500;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      await this.db
        .insert(priceData)
        .values(
          chunk.map((r) => ({
            symbol,
            tradeDate: r.tradeDate,
            open: String(r.open),
            high: String(r.high),
            low: String(r.low),
            close: String(r.close),
            volume: Math.round(r.volume),
            adjustedClose: String(r.close),
            splitFactor: '0',
            dividend: '0',
            dataSource: 'CSV',
            adjustmentMethod: 'raw',
          })),
        )
        .onConflictDoUpdate({
          target: [priceData.symbol, priceData.tradeDate],
          set: {
            open: sql`excluded.open`,
            high: sql`excluded.high`,
            low: sql`excluded.low`,
            close: sql`excluded.close`,
            volume: sql`excluded.volume`,
            adjustedClose: sql`excluded.adjusted_close`,
            updatedAt: new Date(),
          },
        });
    }

    const totalRows = await this.db
      .select({ value: count() })
      .from(priceData)
      .where(eq(priceData.symbol, symbol));

    await this.refreshMetaFromData(symbol, 'CSV', 'raw');

    return {
      symbol,
      inserted: rows.length,
      invalid,
      total: Number(totalRows[0]?.value ?? 0),
    };
  }

  async upsertBars(
    symbol: string,
    rows: (BarSeriesRow & {
      adjustedClose?: number | null;
      splitFactor?: number;
      dividend?: number;
    })[],
    options: { source: string; adjustmentMethod: string },
  ): Promise<{ inserted: number; updated: number }> {
    const normalized = symbol.trim().toUpperCase();
    const chunkSize = 500;
    let inserted = 0;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const result = await this.db
        .insert(priceData)
        .values(
          chunk.map((r) => ({
            symbol: normalized,
            tradeDate: r.tradeDate,
            open: String(r.open),
            high: String(r.high),
            low: String(r.low),
            close: String(r.close),
            volume: Math.round(r.volume),
            adjustedClose:
              r.adjustedClose === undefined || r.adjustedClose === null
                ? String(r.close)
                : String(r.adjustedClose),
            splitFactor: String(r.splitFactor ?? 0),
            dividend: String(r.dividend ?? 0),
            dataSource: options.source,
            adjustmentMethod: options.adjustmentMethod,
          })),
        )
        .onConflictDoUpdate({
          target: [priceData.symbol, priceData.tradeDate],
          set: {
            open: sql`excluded.open`,
            high: sql`excluded.high`,
            low: sql`excluded.low`,
            close: sql`excluded.close`,
            volume: sql`excluded.volume`,
            adjustedClose: sql`excluded.adjusted_close`,
            splitFactor: sql`excluded.split_factor`,
            dividend: sql`excluded.dividend`,
            dataSource: sql`excluded.data_source`,
            adjustmentMethod: sql`excluded.adjustment_method`,
            updatedAt: new Date(),
          },
        })
        .returning({ id: priceData.id });
      inserted += result.length;
    }
    const totalRows = await this.db
      .select({ value: count() })
      .from(priceData)
      .where(eq(priceData.symbol, normalized));
    const total = Number(totalRows[0]?.value ?? 0);
    return { inserted, updated: Math.max(0, total - inserted) };
  }

  async refreshMetaFromData(
    symbol: string,
    source?: string,
    adjustmentMethod?: string,
    checksum?: string,
  ): Promise<void> {
    const normalized = symbol.trim().toUpperCase();
    const rows = await this.db
      .select({
        barCount: count(),
        firstDate: min(priceData.tradeDate),
        lastDate: max(priceData.tradeDate),
        dataSource: min(priceData.dataSource),
        adjustmentMethod: min(priceData.adjustmentMethod),
      })
      .from(priceData)
      .where(eq(priceData.symbol, normalized));
    const agg = rows[0];
    if (!agg || Number(agg.barCount) === 0) return;
    const value = {
      symbol: normalized,
      source: source ?? agg.dataSource ?? 'CSV',
      adjustmentMethod: adjustmentMethod ?? agg.adjustmentMethod ?? 'raw',
      firstDate: agg.firstDate ?? null,
      lastDate: agg.lastDate ?? null,
      barCount: Number(agg.barCount),
      checksum: checksum ?? '',
      lastDownloadedAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(marketDataMeta)
      .values(value)
      .onConflictDoUpdate({
        target: marketDataMeta.symbol,
        set: {
          source: value.source,
          adjustmentMethod: value.adjustmentMethod,
          firstDate: value.firstDate,
          lastDate: value.lastDate,
          barCount: value.barCount,
          checksum: value.checksum,
          lastDownloadedAt: value.lastDownloadedAt,
          lastError: null,
          updatedAt: new Date(),
        },
      });
  }

  async recordMetaError(symbol: string, message: string): Promise<void> {
    const normalized = symbol.trim().toUpperCase();
    await this.db
      .insert(marketDataMeta)
      .values({
        symbol: normalized,
        source: '',
        adjustmentMethod: 'raw',
        checksum: '',
        lastError: message,
      })
      .onConflictDoUpdate({
        target: marketDataMeta.symbol,
        set: { lastError: message, updatedAt: new Date() },
      });
  }

  async getMeta(symbol: string): Promise<{
    source: string;
    adjustmentMethod: string;
    checksum: string;
    lastDate: string | null;
    lastError: string | null;
  } | null> {
    const normalized = symbol.trim().toUpperCase();
    const rows = await this.db
      .select()
      .from(marketDataMeta)
      .where(eq(marketDataMeta.symbol, normalized))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      source: row.source ?? '',
      adjustmentMethod: row.adjustmentMethod ?? 'raw',
      checksum: row.checksum ?? '',
      lastDate: row.lastDate ?? null,
      lastError: row.lastError ?? null,
    };
  }

  async getBars(
    symbol: string,
    startDate?: string,
    endDate?: string,
    useAdjusted = true,
  ): Promise<BarSeriesRow[]> {
    const normalized = symbol.trim().toUpperCase();
    const conditions = [eq(priceData.symbol, normalized)];
    if (startDate) conditions.push(gte(priceData.tradeDate, startDate));
    if (endDate) conditions.push(lte(priceData.tradeDate, endDate));
    const rows = await this.db
      .select({
        tradeDate: priceData.tradeDate,
        open: priceData.open,
        high: priceData.high,
        low: priceData.low,
        close: priceData.close,
        volume: priceData.volume,
        adjustedClose: priceData.adjustedClose,
      })
      .from(priceData)
      .where(and(...conditions))
      .orderBy(asc(priceData.tradeDate));
    return rows.map((r) => toAdjustedBar(r as RawPriceRow, useAdjusted));
  }

  async getStoredBars(
    symbol: string,
    startDate?: string,
    endDate?: string,
  ): Promise<StoredPriceBar[]> {
    const normalized = symbol.trim().toUpperCase();
    const conditions = [eq(priceData.symbol, normalized)];
    if (startDate) conditions.push(gte(priceData.tradeDate, startDate));
    if (endDate) conditions.push(lte(priceData.tradeDate, endDate));
    const rows = await this.db
      .select({
        tradeDate: priceData.tradeDate,
        open: priceData.open,
        high: priceData.high,
        low: priceData.low,
        close: priceData.close,
        volume: priceData.volume,
        adjustedClose: priceData.adjustedClose,
        splitFactor: priceData.splitFactor,
        dividend: priceData.dividend,
        dataSource: priceData.dataSource,
        adjustmentMethod: priceData.adjustmentMethod,
      })
      .from(priceData)
      .where(and(...conditions))
      .orderBy(asc(priceData.tradeDate));
    return rows.map((r) => ({
      tradeDate: r.tradeDate,
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
      adjustedClose: r.adjustedClose === null ? null : Number(r.adjustedClose),
      splitFactor: Number(r.splitFactor),
      dividend: Number(r.dividend),
      dataSource: r.dataSource,
      adjustmentMethod: r.adjustmentMethod,
    }));
  }

  async getBarsWithWarmup(
    symbol: string,
    startDate: string,
    endDate: string,
    warmupBarsNeeded: number,
  ): Promise<BarsWithWarmup> {
    const normalized = symbol.trim().toUpperCase();
    const main = await this.getBars(normalized, startDate, endDate, true);
    let warmup: BarSeriesRow[] = [];
    if (warmupBarsNeeded > 0) {
      const rows = await this.db
        .select({
          tradeDate: priceData.tradeDate,
          open: priceData.open,
          high: priceData.high,
          low: priceData.low,
          close: priceData.close,
          volume: priceData.volume,
          adjustedClose: priceData.adjustedClose,
        })
        .from(priceData)
        .where(
          and(
            eq(priceData.symbol, normalized),
            lt(priceData.tradeDate, startDate),
          ),
        )
        .orderBy(desc(priceData.tradeDate))
        .limit(warmupBarsNeeded);
      warmup = rows
        .reverse()
        .map((r) => toAdjustedBar(r as RawPriceRow, true));
    }
    return {
      bars: [...warmup, ...main],
      warmupCount: warmup.length,
      mainCount: main.length,
    };
  }

  async getDatasetInfo(symbol: string, bars: BarSeriesRow[]): Promise<DatasetInfo> {
    const normalized = symbol.trim().toUpperCase();
    const meta = await this.getMeta(normalized);
    const rows = await this.db
      .select({
        dataSource: min(priceData.dataSource),
        adjustmentMethod: min(priceData.adjustmentMethod),
      })
      .from(priceData)
      .where(eq(priceData.symbol, normalized));
    const source = meta?.source || rows[0]?.dataSource || 'CSV';
    const adjustmentMethod = rows[0]?.adjustmentMethod ?? meta?.adjustmentMethod ?? 'raw';
    return {
      source,
      adjustmentMethod,
      checksum: checksumBars(bars),
      isSynthetic: isSyntheticData(normalized, source),
    };
  }

  async completeness(symbol: string): Promise<CompletenessReport> {
    const normalized = symbol.trim().toUpperCase();
    const stored = await this.getStoredBars(normalized);
    if (stored.length === 0) {
      throw new BadRequestException('该标的没有行情数据');
    }
    const firstDate = stored[0].tradeDate;
    const lastDate = stored[stored.length - 1].tradeDate;
    const expected = getUsTradingDays(firstDate, lastDate);
    const present = new Set(stored.map((b: StoredPriceBar) => b.tradeDate));
    const missing = expected.filter((d: string) => !present.has(d));
    const invalidOhlc = stored.filter(
      (b: StoredPriceBar) =>
        !isValidOhlc({ open: b.open, high: b.high, low: b.low, close: b.close }),
    ).length;
    const uniqueDates = new Set(stored.map((b: StoredPriceBar) => b.tradeDate));
    const duplicateDates = stored.length - uniqueDates.size;
    const source = stored[0].dataSource;
    const adjustmentMethod = stored[0].adjustmentMethod;
    const warnings: string[] = [];
    if (missing.length > 0) {
      warnings.push(`缺失 ${missing.length} 个交易日数据`);
    }
    if (invalidOhlc > 0) {
      warnings.push(`存在 ${invalidOhlc} 条 OHLC 关系异常记录`);
    }
    if (isSyntheticData(normalized, source)) {
      warnings.push('合成数据，仅用于功能测试，不代表真实市场表现');
    }
    return {
      symbol: normalized,
      dataSource: source,
      adjustmentMethod,
      isSynthetic: isSyntheticData(normalized, source),
      rowCount: stored.length,
      firstDate,
      lastDate,
      expectedTradingDays: expected.length,
      missingDates: missing.slice(0, 200),
      missingCount: missing.length,
      invalidOhlc,
      duplicateDates,
      warnings,
    };
  }

  async getBenchmarkReturn(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<number | null> {
    const bars = await this.getBars(symbol, startDate, endDate, true);
    if (bars.length < 2) return null;
    const first = bars[0].close;
    const last = bars[bars.length - 1].close;
    if (!(first > 0)) return null;
    return (last / first - 1) * 100;
  }

  async removeSymbol(symbol: string): Promise<{ symbol: string; deleted: number }> {
    const normalized = symbol.trim().toUpperCase();
    const deleted = await this.db
      .delete(priceData)
      .where(eq(priceData.symbol, normalized))
      .returning({ id: priceData.id });
    await this.db
      .delete(marketDataMeta)
      .where(eq(marketDataMeta.symbol, normalized));
    return { symbol: normalized, deleted: deleted.length };
  }
}
