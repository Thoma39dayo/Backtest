import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checksum } from '../portfolio.mjs';
import freeze from './freeze.json' with { type: 'json' };
const scalar = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v === null || typeof v !== 'object'));
const fmt = (v) =>
  typeof v === 'number' ? String(+v.toFixed(7)) : '"' + String(v ?? '').replaceAll('"', '""') + '"';
export function csv(rows) {
  const cols = Array.from(new Set(rows.flatMap((x) => Object.keys(x))));
  return (
    '\ufeff' +
    cols.join(',') +
    '\r\n' +
    rows.map((r) => cols.map((k) => fmt(r[k])).join(',')).join('\r\n')
  );
}
export function deliver(dir, { report: r, observations }, sources) {
  const write = (name, data) => writeFileSync(join(dir, 'Backtest_V31_' + name), data, { flag: 'wx' });
  const dump = (name, rows) => write(name + '.csv', csv(rows));
  const all = Object.values(r.results);
  r.freeze = freeze;
  r.freezeDigest = checksum(freeze);
  r.meta = {
    engineVersion: '3.1',
    strategyVersion: '3.1',
    executionMode: 'next_open',
    costAssumptions: '5 and 10 bp each side, zero cash interest, zero commission and tax',
    executionAssumptions:
      'Long only. Gap through stop fills at open. Daily stop before target, adverse reversal allowed. Calendar year close liquidation.',
    metrics: '252 trading sessions, USD 100000, cash rate zero',
    warmupBars: 51,
    dataSource: 'members27, weib08 pinned OHLCV, supplied ETF series, French 12 industries proxy',
    adjustmentMethod: 'adj_close/close, volume as supplied, turnover based on source close',
    datasetChecksum: checksum(sources),
    sources,
    warnings: [
      '2018–2025 previously researched. 2018–2024 replay only.',
      'Incomplete delisting coverage and historical membership announcements.',
      'No vintage accounting data. French industry proxy is exploratory.',
      'Blocked bootstrap paths are conditional on observed history.',
    ],
  };
  r.selection = all.map(({ id, trades }) => {
    const base = r.results.P.trades;
    const map = (a) => new Map(a.map((t) => [t.symbol + '/' + t.signalDate, t.pnl]));
    const old = map(base),
      now = map(trades);
    const novel = [...now].filter(([k]) => !old.has(k)),
      lost = [...old].filter(([k]) => !now.has(k));
    const total = (a) => a.reduce((s, [, x]) => s + x, 0);
    const shared = total([...now].filter(([k]) => old.has(k)).map(([k, x]) => [k, x - old.get(k)]));
    return {
      id,
      newN: novel.length,
      newNet: total(novel),
      removedN: lost.length,
      removedNet: total(lost),
      commonChange: shared,
      deltaStock: total(novel) - total(lost) + shared,
    };
  });
  const serialize = (x) =>
    JSON.stringify(x, (k, v) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw Error('Non-finite ' + k);
      return v;
    });
  const pairs = (a) =>
    a.flatMap((o) =>
      o.metrics.map((x, i) => ({ ...scalar(o), bps: i ? 10 : 5, ...scalar(x), ...x.annual, ...x.mc })),
    );
  dump('Summary', pairs(all));
  dump('Signals', observations);
  dump('Forward', r.groups);
  dump(
    'Trades',
    all.flatMap((o) => o.trades.map((t) => ({ id: o.id, ...t }))),
  );
  dump(
    'Daily',
    all.flatMap((o) =>
      o.daily.map((row, i) => ({
        id: o.id,
        date: r.dates[i],
        ...Object.fromEntries(r.fields.map((k, j) => [k, row[j]])),
        matchedEquity: o.matched[i],
      })),
    ),
  );
  dump('Sensitivity', pairs([...r.stress, ...r.omit, ...r.opportunity]));
  dump('Attribution', r.selection);
  dump('V30', r.old);
  dump(
    'Audit',
    r.legacy.map((x) => ({ ...scalar(x), ...x.counts })),
  );
  write('Research.json', serialize(r));
  const display = {
    ...r,
    omit: undefined,
    results: Object.fromEntries(all.map((o) => [o.id, { ...o, trades: undefined, adds: undefined }])),
    leave: [],
  };
  for (const [id, arr] of Map.groupBy(r.omit, (x) => x.id)) {
    const a = arr
      .map((x) => ({ symbol: x.symbol, cagr: x.metrics[0].cagr }))
      .sort((x, y) => x.cagr - y.cagr);
    display.leave.push({
      id,
      n: a.length,
      worst: a[0].symbol,
      min: a[0].cagr,
      max: a.at(-1).cagr,
      negative: a.filter((x) => x.cagr < 0).length,
    });
  }
  const template = readFileSync(new URL('./dashboard.html', import.meta.url), 'utf8');
  const data = JSON.stringify(display, (_, v) => (typeof v === 'number' ? +v.toFixed(6) : v)).replaceAll(
    '<',
    '\\u003c',
  );
  write(
    'Alpha.html',
    template.replace('/*DATA31*/null', () => data),
  );
}
