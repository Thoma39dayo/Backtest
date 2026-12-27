import { readFileSync as read, writeFileSync as write } from 'node:fs';
import { join } from 'node:path';
import { csv } from '../alpha31/export.mjs';
import { stats } from '../alpha31/metrics.mjs';
const dir = process.argv[2],
  db = JSON.parse(read(join(dir, 'Research.json')));
const annual = [];
for (const r of db.rows) {
  const a = db.daily
    .filter((x) => x.id === r.id && x.bps === r.bps)
    .map((x, i, v) => ({
      year: x.date.slice(0, 4),
      p: x.equity / (v[i - 1]?.equity ?? 1e5) - 1,
      b: x.matched / (v[i - 1]?.matched ?? 1e5) - 1,
    }));
  for (const [year, part] of Map.groupBy(a, (x) => x.year)) {
    const rest = a.filter((x) => x.year !== year);
    const calc = (d, k) => stats(d.map((x) => x[k]));
    const p = calc(part, 'p').ret,
      b = calc(part, 'b').ret;
    const without = calc(rest, 'p').cagr,
      fixed = calc(rest, 'b').cagr;
    annual.push({
      id: r.id,
      bps: r.bps,
      year,
      p,
      b,
      spread: p - b,
      without,
      fixed,
      withoutSpread: without - fixed,
    });
  }
}
write(join(dir, 'annual.csv'), csv(annual), { flag: 'wx' });
const { signals, trades, daily, ...data } = db;
data.annual = annual;
data.paths = Object.fromEntries(
  data.rows.map((r) => [
    r.id + r.bps,
    daily
      .filter((x) => x.id === r.id && x.bps === r.bps)
      .map((x) => [x.date, ...[x.equity, x.matched, x.dd, x.invested].map((n) => +n.toFixed(4))]),
  ]),
);
const html = read(new URL('./dashboard.html', import.meta.url), 'utf8').replace('/*DB*/', () =>
  JSON.stringify(data).replaceAll('<', '\\u003c'),
);
write(join(dir, 'Backtest_V32.html'), html, { flag: 'wx' });
