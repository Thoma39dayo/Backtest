import { Inject, Injectable } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, count, eq, max, min, sql } from 'drizzle-orm';
import { priceData } from '@server/database/schema';
import type { ImportPriceDataResponse, SymbolSummary } from '@shared/api.interface';
import { ImportPriceDataDto } from './data-import.dto';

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

    return groups.map((g) => ({
      symbol: g.symbol,
      barCount: Number(g.barCount),
      startDate: g.startDate ?? '',
      endDate: g.endDate ?? '',
      lastClose: lastMap.get(g.symbol) ?? 0,
    }));
  }

  async importSymbol(dto: ImportPriceDataDto): Promise<ImportPriceDataResponse> {
    const symbol = dto.symbol.trim().toUpperCase();
    const deduped = new Map<string, ImportPriceDataDto['rows'][number]>();
    for (const row of dto.rows) {
      deduped.set(row.tradeDate, row);
    }
    const rows = Array.from(deduped.values()).sort((a, b) =>
      a.tradeDate < b.tradeDate ? -1 : 1,
    );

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
            updatedAt: new Date(),
          },
        });
    }

    const totalRows = await this.db
      .select({ value: count() })
      .from(priceData)
      .where(eq(priceData.symbol, symbol));

    return {
      symbol,
      inserted: rows.length,
      total: Number(totalRows[0]?.value ?? 0),
    };
  }

  async getBars(symbol: string, startDate?: string, endDate?: string) {
    const normalized = symbol.trim().toUpperCase();
    const conditions = [eq(priceData.symbol, normalized)];
    if (startDate) conditions.push(sql`${priceData.tradeDate} >= ${startDate}`);
    if (endDate) conditions.push(sql`${priceData.tradeDate} <= ${endDate}`);
    const rows = await this.db
      .select({
        tradeDate: priceData.tradeDate,
        open: priceData.open,
        high: priceData.high,
        low: priceData.low,
        close: priceData.close,
        volume: priceData.volume,
      })
      .from(priceData)
      .where(sql.join(conditions, sql` AND `))
      .orderBy(asc(priceData.tradeDate));
    return rows.map((r) => ({
      tradeDate: r.tradeDate,
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }));
  }

  async removeSymbol(symbol: string): Promise<{ symbol: string; deleted: number }> {
    const normalized = symbol.trim().toUpperCase();
    const deleted = await this.db
      .delete(priceData)
      .where(eq(priceData.symbol, normalized))
      .returning({ id: priceData.id });
    return { symbol: normalized, deleted: deleted.length };
  }
}
