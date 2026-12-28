import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { panel } from './breadth.mjs';
import { readPrices } from './data.mjs';
import { annual29 } from './capital29.mjs';
import { analyse30, scan30 } from './analysis30.mjs';
import { replay30 } from './study30.mjs';
import { calibrate30 } from './tune30.mjs';
import { page30 } from './report30.mjs';
import { showReport } from './platform.mjs';
const [file, from, to, ...flags] = process.argv.slice(2);
if (
  !file ||
  !from ||
  !to ||
  flags.some((x) => !['--wide', '--allow-incomplete', '--open', '--calibrate'].includes(x))
)
  throw Error(
    'node terminal/research30.mjs prices.json YYYY-MM-DD YYYY-MM-DD [--wide --allow-incomplete] [--calibrate] [--open]',
  );
const wide = flags.includes('--wide');
const { series, metadata } = await readPrices(file);
const roster = wide
  ? JSON.parse(await readFile(new URL('./members27.json', import.meta.url), 'utf8'))
  : null;
const load = async (w) => {
  if (!wide) return { series, metadata };
  const data = await panel(
    'backtest-local/cache24/quotes27',
    roster,
    w.from,
    w.to,
    flags.includes('--allow-incomplete'),
    true,
  );
  for (const name of ['SPY', 'QQQ'])
    if (series[name]) {
      data.series[name] = series[name];
      data.metadata[name] = metadata[name];
    }
  return data;
};
const windows = annual29(from, to);
if (flags.includes('--calibrate')) {
  if (!wide || from !== '2018-01-01' || to !== '2020-12-31')
    throw Error('Calibration requires --wide 2018-01-01 2020-12-31');
  const training = await calibrate30(windows, load, console.log);
  console.table(training.scores);
  console.log('Selected', training.selected);
} else {
  let snapshot;
  const raw = await replay30(
    windows,
    async (w) => {
      const data = await load(w);
      if (w === windows.at(-1)) snapshot = scan30(data, w);
      return data;
    },
    { log: console.log, type: wide ? 'historical' : 'fixed' },
  );
  const report = analyse30(raw, snapshot);
  await mkdir('backtest-local', { recursive: true });
  const dir = await mkdtemp('backtest-local/selection30-');
  await writeFile(join(dir, 'selection.json'), JSON.stringify(report));
  const page = join(dir, 'index.html');
  await writeFile(page, page30([report]));
  console.table(
    report.result.map((x) => ({
      id: x.id,
      returnPct: x.summary.returnPct,
      tradeNet: x.summary.net,
      core: x.summary.core,
      maxDD: x.summary.dd,
      exposure: x.summary.exposure,
    })),
  );
  showReport(page, flags.includes('--open'));
}
