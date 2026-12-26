import { readFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readPrices } from './data.mjs';
import { panel } from './breadth.mjs';
import { resilience28 } from './resilience28.mjs';
import { calendarFolds, walk28 } from './walk28.mjs';
import { finish28 } from './report28.mjs';
import { showReport } from './platform.mjs';
const args = process.argv.slice(2);
const wide = args.includes('--wide');
if (!args[0])
  throw Error('Usage: node terminal/validate28.mjs prices.json [--wide --allow-incomplete] [--open]');
const { series, metadata } = await readPrices(args[0]);
if (!series.SPY) throw Error('SPY required');
const roster = JSON.parse(await readFile(new URL('./members27.json', import.meta.url), 'utf8'));
await mkdir('backtest-local', { recursive: true });
const dir = await mkdtemp('backtest-local/validation28-');
console.log(dir);
const load = async (dates) => {
  if (!wide) return { series };
  const data = await panel(
    'backtest-local/cache24/quotes27',
    roster,
    dates.from,
    dates.to,
    args.includes('--allow-incomplete'),
    true,
  );
  data.series.SPY = series.SPY;
  return data;
};
const raw = await walk28(calendarFolds(), load, {
  log: console.log,
  checkpoint: (x, i) => writeFile(join(dir, 'fold-' + i + '.json'), JSON.stringify(x)),
});
raw.type = wide ? 'historical' : 'fixed';
raw.metadata = wide ? { SPY: metadata.SPY } : metadata;
raw.sensitivity = await resilience28(raw, load, console.log);
const report = await finish28(raw, dir);
showReport(report, args.includes('--open'));
