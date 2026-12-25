import type { PriceBar, StoredPriceBar } from '@shared/api.interface';

export interface IncomingBar extends PriceBar {
  adjustedClose?: number | null;
  splitFactor?: number;
  dividend?: number;
}

export function planImport(
  stored: StoredPriceBar[],
  rows: IncomingBar[],
  options: { source: string; adjustmentMethod: string },
): { error: string } | { changed: IncomingBar[]; inserted: number } {
  const old = new Map(stored.map((bar) => [bar.tradeDate, bar]));
  const incoming = new Set(rows.map((bar) => bar.tradeDate));
  const uncovered = stored.filter((bar) => !incoming.has(bar.tradeDate));
  if (
    uncovered.some(
      (bar) =>
        bar.dataSource !== options.source || bar.adjustmentMethod !== options.adjustmentMethod,
    )
  ) {
    return { error: '切换来源或复权方式须覆盖全部已有日期，原数据未修改' };
  }
  if (options.adjustmentMethod !== 'raw' && uncovered.length) {
    return { error: '复权数据未覆盖全部已有日期，请下载完整历史，避免混用不同复权基准' };
  }

  const changed = rows.filter((r) => {
    const prior = old.get(r.tradeDate);
    return (
      !prior ||
      prior.open !== r.open ||
      prior.high !== r.high ||
      prior.low !== r.low ||
      prior.close !== r.close ||
      prior.volume !== Math.round(r.volume) ||
      prior.adjustedClose !== (r.adjustedClose ?? r.close) ||
      prior.splitFactor !== (r.splitFactor ?? 0) ||
      prior.dividend !== (r.dividend ?? 0) ||
      prior.dataSource !== options.source ||
      prior.adjustmentMethod !== options.adjustmentMethod
    );
  });
  const inserted = changed.filter((row) => !old.has(row.tradeDate)).length;
  return { changed, inserted };
}
