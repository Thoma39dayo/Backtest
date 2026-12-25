import { report27 } from './report27.mjs';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { readPrices } from './data.mjs';
import { panel } from './breadth.mjs';
import { select27, window27, windows } from './compare27.mjs';
import { showReport } from './platform.mjs';
const args = process.argv.slice(2);
if (!args[0]) throw Error('node terminal/study27.mjs prices.json --wide --allow-incomplete');
const wide = args.includes('--wide');
const [a, b] = windows('2018-01-01', '2024-12-31', '2023-01-01');
const { series, metadata } = await readPrices(args[0]);
if (!series.SPY) throw Error('SPY required');
const roster = JSON.parse(await readFile(new URL('./members27.json', import.meta.url), 'utf8'));
async function run(period) {
  let prices = series,
    universe = {},
    source = metadata,
    coverage;
  if (wide) {
    const data = await panel(
      'backtest-local/cache24/quotes27',
      roster,
      period.from,
      period.to,
      args.includes('--allow-incomplete'),true,
    );
    prices = { ...data.series, SPY: series.SPY, ...(series.QQQ ? { QQQ: series.QQQ } : {}) };
    universe = data.universe;
    source = { ...data.metadata, SPY: metadata.SPY, QQQ: metadata.QQQ };
    coverage = { ...data.coverage, audit: data.audit, checksum: data.rosterChecksum };
    console.log(period, coverage.included, coverage.requested, coverage.pct);
  }
  const result = window27(prices, { ...period, universe });
  console.table(
    Object.values(result.results).map(
      ({ label, returnPct, maxDrawdownPct, count, sharpe, profitFactor }) => ({
        label,
        returnPct,
        maxDrawdownPct,
        count,
        sharpe,
        profitFactor,
      }),
    ),
  );
  return { ...result, coverage, source };
}
const train = await run(a);
const choice = select27(train);
console.log('Locked selection', choice);
const test = await run(b);
const study = { train, ...choice, test, type: wide ? 'historical' : 'fixed' };
await mkdir('backtest-local', { recursive: true });
const dir = await mkdtemp('backtest-local/study27-');
await writeFile(join(dir, 'study.json'), JSON.stringify(study));
console.log(dir);
const out = join(dir, 'index.html');
await writeFile(out, report27([study]));
showReport(out, args.includes('--open'));
