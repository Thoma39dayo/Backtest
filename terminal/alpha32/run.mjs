import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { build } from '../alpha31/tape.mjs';
import { build as linked } from './linked.generated.mjs';
import { study } from './study.mjs';
import { csv } from '../alpha31/export.mjs';
import design from './design.json' with { type: 'json' };
import aliases from './aliases.json' with { type: 'json' };
const [prices, dir, archive] = process.argv.slice(2);
if (!prices || !dir || !archive) throw Error('See README');
const prior = JSON.parse(read(archive));
const hash = (file) => createHash('sha256').update(read(file)).digest('hex');
const sources = prior.meta.sources;
for (const [k, p] of Object.entries({
  ETF: prices,
  'members27.json': 'terminal/members27.json',
  'industries25.csv': 'backtest-local/industries25.csv',
  ...Object.fromEntries(
    [0, 1, 2, 3].map((i) => ['stock' + i + '.parquet', 'backtest-local/cache24/stock' + i + '.parquet']),
  ),
})) {
  if (hash(p) !== sources[k]) throw Error('Source changed ' + k);
}
const out = study(
  await build(prices),
  await linked(prices),
  read('backtest-local/industries25.csv', 'utf8'),
);
for (const [id, old] of [
  ['Original', 'P'],
  ['S', 'S'],
]) {
  for (const [i, bps] of [5, 10].entries()) {
    const a = out.rows.find((x) => x.id === id && x.bps === bps),
      b = prior.results[old].metrics[i];
    for (const k of ['final', 'cagr', 'dd', 'sharpe', 'trades', 'cost'])
      if (Math.abs(a[k] - b[k]) > 1e-6) throw Error('Failed replication ' + id + ' ' + k);
  }
  const curve = out.daily.filter((x) => x.id === id && x.bps === 5);
  if (
    curve.length !== prior.dates.length ||
    curve.some(
      (x, i) => x.date !== prior.dates[i] || Math.abs(x.equity - prior.results[old].daily[i][0]) > 1e-6,
    )
  )
    throw Error('Equity mismatch');
}
const data = { design, aliases, sources, ...out };
mkdirSync(dir);
for (const [name, arr] of Object.entries(out))
  if (Array.isArray(arr) && name !== 'walk') write(join(dir, name + '.csv'), csv(arr));
write(join(dir, 'Research.json'), JSON.stringify(data));
console.table(
  out.rows
    .filter((x) => x.bps === 5)
    .map(({ id, cagr, dd, sharpe, pf, excess, excess05 }) => ({
      id,
      cagr,
      dd,
      sharpe,
      pf,
      excess,
      excess05,
    })),
);
console.log(out.counts);
