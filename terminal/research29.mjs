import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { panel } from './breadth.mjs';
import { readPrices } from './data.mjs';
import { annual29, experiment29, analyse29 } from './capital29.mjs';
import { page29 } from './report29.mjs';
import { showReport } from './platform.mjs';
const [file, from, to, ...flags] = process.argv.slice(2);
if (
  !file ||
  !from ||
  !to ||
  flags.some(
    (x) => !['--wide', '--allow-incomplete', '--open'].includes(x) && !/^--rate=\d+(\.\d+)?$/.test(x),
  )
)
  throw Error(
    'node terminal/research29.mjs prices.json YYYY-MM-DD YYYY-MM-DD [--wide --allow-incomplete] [--rate=3] [--open]',
  );
const wide = flags.includes('--wide');
const { series, metadata } = await readPrices(file);
const roster = wide
  ? JSON.parse(await readFile(new URL('./members27.json', import.meta.url), 'utf8'))
  : null;
const load = async (w) => {
  if (!wide) return { series };
  const data = await panel(
    'backtest-local/cache24/quotes27',
    roster,
    w.from,
    w.to,
    flags.includes('--allow-incomplete'),
    true,
  );
  data.series.SPY = series.SPY;
  return data;
};
const rate = Number(flags.find((x) => x.startsWith('--rate='))?.slice(7) ?? 3);
const raw = await experiment29(annual29(from, to), load, {
  rate,
  log: console.log,
  type: wide ? 'historical' : 'fixed',
  metadata: wide ? { SPY: metadata.SPY, stocks: 'quotes27 / adjusted' } : metadata,
});
const report = analyse29(raw);
await mkdir('backtest-local', { recursive: true });
const dir = await mkdtemp('backtest-local/capital29-');
await writeFile(join(dir, 'capital.json'), JSON.stringify(report));
const page = join(dir, 'index.html');
await writeFile(page, page29([report]));
console.table(
  report.result.map((x) => ({
    id: x.id,
    returnPct: x.summary.returnPct,
    tradeNet: x.summary.net,
    interest: x.summary.interest,
    maxDD: x.summary.dd,
    exposure: x.summary.exposure,
  })),
);
showReport(page, flags.includes('--open'));
