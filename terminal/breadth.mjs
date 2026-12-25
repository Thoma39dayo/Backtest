import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { decode, symbolName, csvRows, normalize } from './data.mjs';
import { checkDate, runPortfolio, round, checksum } from './portfolio.mjs';
import { intervals } from './selection.mjs';

const benchmark = (s) => s === 'QQQ' || s === 'SPY';
export const snapshot = async () =>
  JSON.parse(await readFile(new URL('./members-2018-24.json', import.meta.url), 'utf8'));

// Validate a complete ticker before including any of its intervals. Never bridge a gap.
export async function panel(folder, roster, from, to, allowIncomplete = false, datedCsv = false) {
  const sessions = getUsTradingDays(from, to, 20001);
  const audit = [],
    series = {},
    universe = {},
    metadata = {};
  const days = sessions.map((date) => ({ date, expected: 0, covered: 0, ready: 0 }));
  for (const [symbol, member] of Object.entries(roster)) {
    if (symbolName(symbol) !== symbol || benchmark(symbol)) throw Error('Invalid member ' + symbol);
    const spans = intervals(member, symbol, checkDate);
    const active = days.filter((x) => spans.some((m) => x.date >= m.from && x.date <= m.to));
    if (!active.length) continue;
    for (const day of active) day.expected++;
    const first = active[0].date,
      last = active.at(-1).date;
    const record = {
      symbol,
      first,
      last,
      expected: active.length,
      ready: 0,
      status: 'excluded',
      reason: '',
    };
    audit.push(record);
    const file = join(folder, symbol + '.csv');
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      record.reason = 'missing_file';
      continue;
    }
    try {
      // Wide study CSVs have an explicit date column. Never let invalid OHLCV
      // after this window decide which constituents are eligible for training.
      const data = datedCsv
        ? normalize(
            csvRows(text).filter((row) => checkDate(row.date) <= last),
            symbol,
          )
        : decode(text, file);
      if (Object.keys(data.series).length !== 1 || !data.series[symbol]) throw Error('ticker_mismatch');
      if (data.metadata[symbol].endsWith(' / raw')) throw Error('unadjusted');
      const bars = data.series[symbol].filter((b) => b.tradeDate <= last);
      const start = bars.findIndex((b) => b.tradeDate >= first);
      if (start < 0 || bars[start].tradeDate !== first) throw Error('missing_start ' + first);
      const slice = bars.slice(Math.max(0, start - 51));
      const calendar = getUsTradingDays(slice[0].tradeDate, last, 21000);
      const gap = calendar.find((date, i) => date !== slice[i]?.tradeDate);
      if (gap || slice.length !== calendar.length) throw Error('calendar_gap ' + (gap ?? last));
      const ready = bars[51]?.tradeDate;
      for (const d of active) {
        d.covered++;
        if (ready && d.date >= ready) {
          record.ready++;
          d.ready++;
        }
      }
      record.status = 'included';
      series[symbol] = bars;
      metadata[symbol] = data.metadata[symbol];
      universe[symbol] = spans;
    } catch (error) {
      record.reason = error.message;
    }
  }
  const excluded = audit.filter((x) => x.status === 'excluded');
  if (excluded.length && !allowIncomplete)
    throw Error(
      'Missing or invalid history for ' +
        excluded.length +
        ' symbols: ' +
        excluded.map((r) => r.symbol).join(', ') +
        '. Repair files or explicitly use --allow-incomplete.',
    );
  if (!Object.keys(series).length) throw Error('No usable members in ' + folder);
  const total = (k) => days.reduce((a, b) => a + b[k], 0);
  const coverage = {
    requested: audit.length,
    included: Object.keys(series).length,
    expectedDays: total('expected'),
    coveredDays: total('covered'),
    readyDays: total('ready'),
    pct: round((total('covered') / total('expected')) * 100),
    min: Math.min(...days.map((d) => d.ready)),
    max: Math.max(...days.map((d) => d.ready)),
    average: round(total('ready') / days.length),
  };
  return { series, universe, metadata, audit, days, coverage, rosterChecksum: checksum(roster) };
}

export function mergeCore(core, pool, cfg) {
  const series = { ...pool.series, ...core },
    universe = { ...pool.universe };
  for (const [s, bars] of Object.entries(core)) {
    if (benchmark(s)) continue;
    const from = bars[0].tradeDate > cfg.from ? bars[0].tradeDate : cfg.from;
    if (from > cfg.to) {
      delete series[s];
      delete universe[s];
      continue;
    }
    universe[s] = [{ from, to: cfg.to }];
  }
  return { series, universe };
}

function stats(name, r) {
  const totals = new Map();
  for (const t of r.trades) totals.set(t.symbol, (totals.get(t.symbol) ?? 0) + t.pnl);
  const [best, amount] = [...totals].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const years = (Date.parse(r.last) - Date.parse(r.first) + 86400000) / 31556952000;
  return {
    name,
    ...r.summary,
    cagr: round(100 * ((r.summary.finalEquity / r.capital) ** (1 / years) - 1)),
    best: amount > 0 ? best : null,
    bestNet: amount > 0 ? round(amount) : null,
    symbols: totals.size,
    flat: r.curve.filter((x) => !x.positions).length,
    reconciled: r.accounting.reconciled,
  };
}

export function measure(pool, core, cfg, history) {
  const { universe, series } = mergeCore(core.series, pool, cfg);
  const original = runPortfolio(core.series, { ...cfg, universe: {} });
  const expanded = runPortfolio(series, { ...cfg, universe });
  const stress = runPortfolio(series, {
    ...cfg,
    universe,
    strict: true,
    costs: { slippagePct: 0.1, spreadPct: 0.05, commissionPerOrder: 1 },
  });
  const rows = [
    stats('原有固定股票池', original),
    stats('歷史成分樣本', history),
    stats('合併股票池', expanded),
    stats('合併 · 保守成交及較高成本', stress),
  ];
  // Diagnostic replay only. The omitted name is identified after the full run.
  const winner = rows[2].best;
  if (winner && Object.keys(universe).length > 1) {
    const without = (obj) => Object.fromEntries(Object.entries(obj).filter(([s]) => s !== winner));
    rows.push(
      stats(
        '合併 · 剔除 ' + winner,
        runPortfolio(without(series), { ...cfg, universe: without(universe) }),
      ),
    );
  }
  const extra = expanded.trades.filter((t) => !Object.hasOwn(core.series, t.symbol));
  const corePnl = expanded.trades
    .filter((t) => Object.hasOwn(core.series, t.symbol))
    .reduce((a, t) => a + t.pnl, 0);
  return {
    rows,
    expandedEvents: expanded.execution.events,
    coreMetadata: core.metadata,
    originalCurve: original.curve,
    coreSymbols: Object.keys(core.series).filter((s) => !benchmark(s)),
    coreSources: original.sources,
    extraCount: extra.length,
    extraNet: round(extra.reduce((a, t) => a + t.pnl, 0)),
    coreNet: round(corePnl),
    delta: round(expanded.summary.net - original.summary.net),
    coverage: pool.coverage,
    audit: pool.audit,
    days: pool.days,
    rosterChecksum: pool.rosterChecksum,
    expandedTrades: expanded.trades,
    expandedCurve: expanded.curve,
  };
}
