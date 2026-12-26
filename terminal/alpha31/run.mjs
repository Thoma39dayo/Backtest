import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { createHash } from 'node:crypto';
import { build } from './tape.mjs';
import { research } from './experiments.mjs';
import { deliver } from './export.mjs';
import { annual29 } from '../capital29.mjs';
import { panel } from '../breadth.mjs';
import { readPrices } from '../data.mjs';
import { replay30 } from '../study30.mjs';
export function sources(file) {
  const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  return Object.fromEntries(
    [
      file,
      'terminal/members27.json',
      'backtest-local/industries25.csv',
      ...[0, 1, 2, 3].map((i) => 'backtest-local/cache24/stock' + i + '.parquet'),
    ].map((p, i) => [i ? p.split('/').at(-1) : 'ETF', hash(p)]),
  );
}
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, dir, audit, archive] = process.argv.slice(2);
  if (!file || !dir) throw Error('See terminal/V31.md');
  const parse = (p) => JSON.parse(readFileSync(p, 'utf8'));
  if (!audit) {
    const { series } = await readPrices(file),
      roster = parse('terminal/members27.json');
    const old = await replay30(
      annual29('2021-01-01', '2024-12-31'),
      async (w) => {
        const data = await panel('backtest-local/cache24/quotes27', roster, w.from, w.to, true, true);
        data.series.SPY = series.SPY;
        data.series.QQQ = series.QQQ;
        return data;
      },
      { type: 'historical', log: console.log },
    );
    writeFileSync(dir, JSON.stringify(old), { flag: 'wx' });
  } else {
    const old = parse(archive),
      legacy = parse(audit);
    if (
      legacy[0].final !==
      old.plans
        .find((p) => p.id === 'P')
        .runs[0].parts.at(-1)
        .days.at(-1).equity
    )
      throw Error('Wrong V3.0 audit');
    const tape = await build(file);
    const out = research(tape, legacy, old);
    mkdirSync(dir);
    deliver(dir, out, sources(file));
    console.log(out.report.counts);
  }
}
