import { readFile } from 'node:fs/promises';
import { readPrices, symbolName } from './data.mjs';
import { relaxed } from './research.mjs';
import { runPortfolio, round, checkDate, checksum } from './portfolio.mjs';
import { industries, industryReturns } from './features.mjs';
import { simulate } from './bootstrap.mjs';
import { panel, snapshot, mergeCore } from './breadth.mjs';
import { intervals } from './selection.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

const all = { volume: true, sector: true, dynamic: true, regime: true };
export const variants = [
  ['base', 'V2.4 基準', {}],
  ['volume', '相對成交量', { volume: true }],
  ['sector', '板塊強度', { sector: true }],
  ['dynamic', '波動調倉', { dynamic: true }],
  ['regime', '市況分級', { regime: true }],
  ['pair', '成交量＋板塊', { volume: true, sector: true }],
  ['all', '四項並用', all],
  ['stressBase', '基準 · 壓力測試', {}, true],
  ['stressVolume', '成交量 · 壓力測試', { volume: true }, true],
  ['stressSector', '板塊 · 壓力測試', { sector: true }, true],
  ['stressDynamic', '調倉 · 壓力測試', { dynamic: true }, true],
  ['stressRegime', '市況 · 壓力測試', { regime: true }, true],
  ['stressPair', '成交量＋板塊 · 壓力測試', { volume: true, sector: true }, true],
  ['stressAll', '四項 · 壓力測試', all, true],
];
export function validateLabels(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || !Object.keys(x).length)
    throw Error('Expected a dated industry map');
  for (const [symbol, entries] of Object.entries(x)) {
    if (symbolName(symbol) !== symbol || !Array.isArray(entries))
      throw Error('Invalid sector map for ' + symbol);
    for (const m of intervals(entries, symbol, checkDate)) {
      if (!industries.includes(m.sector) || !m.knownFrom)
        throw Error('Provide sector code and knownFrom for ' + symbol);
    }
  }
  return x;
}
export function yearly(curve, capital) {
  const values = {};
  let prev = capital;
  for (const p of curve) {
    const y = p.date.slice(0, 4);
    if (!values[y]) values[y] = { start: prev };
    values[y].end = p.equity;
    values[y].pct = round(100 * (p.equity / values[y].start - 1));
    prev = p.equity;
  }
  return values;
}
function runSet(series, cfg, returns, labels, simulation) {
  const runs = {};
  for (const [key, name, rules, stress] of variants) {
    const opts = { ...cfg, lab: { returns, labels, rules }, strict: !!stress };
    if (stress) opts.costs = { slippagePct: 0.1, spreadPct: 0.05, commissionPerOrder: 1 };
    const r = runPortfolio(series, opts);
    const years = (Date.parse(r.last) - Date.parse(r.first) + 86400000) / 31556952000;
    const counts = {};
    for (const order of r.signals) counts[order.status] = (counts[order.status] ?? 0) + 1;
    const { summary, accounting, curve, signals, trades, execution, warnings, costs } = r;
    const cagr = round(100 * ((summary.finalEquity / cfg.capital) ** (1 / years) - 1));
    const mc = simulate(curve, cfg.capital, simulation);
    runs[key] = {
      name,
      rules,
      costs,
      execution,
      summary: { ...summary, cagr },
      counts,
      accounting,
      warnings,
      annual: yearly(curve, cfg.capital),
      mc,
      curve,
      signals,
      trades,
    };
    if (key === 'base')
      Object.assign(runs.base, {
        params: r.params,
        sources: r.sources,
        universe: r.universe,
        benchmarks: r.benchmarks,
      });
  }
  return runs;
}
export async function lab(a, progress = () => {}) {
  const from = checkDate(a.from ?? '2018-01-01'),
    to = checkDate(a.to ?? '2024-12-31');
  if (!a.input || to <= from || Date.parse(to) - Date.parse(from) > 20000 * 86400000)
    throw Error('Use signals --input prices.json and a valid date range');
  if (a.quotes && (from < '2018-01-01' || to > '2024-12-31'))
    throw Error('V2.4 panel covers 2018–2024 only. Omit --quotes for a local basket.');
  if (!a.quotes && a['allow-incomplete']) throw Error('Use --allow-incomplete only with --quotes');
  const days = getUsTradingDays(from, to, 20001);
  if (days.length < 20) throw Error('Need at least 20 trading days');
  const paths = Number(a.paths ?? 5000),
    seed = Number(a.seed ?? 2501);
  const simulation = { paths, seed, block: 20 };
  if (
    !Number.isInteger(paths) ||
    paths < 1 ||
    paths > 50000 ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 4294967295
  )
    throw Error('Use 1–50000 paths and a nonzero unsigned 32-bit seed');
  const raw = await readFile(a.industry ?? 'backtest-local/industries25.csv', 'utf8').catch((e) => {
    if (e.code === 'ENOENT')
      throw Error('Missing industry CSV. Run terminal/industries25.py or supply --industry FILE');
    throw e;
  });
  const labels = a.labels ? validateLabels(JSON.parse(await readFile(a.labels, 'utf8'))) : undefined;
  const core = await readPrices(a.input);
  const spy = core.series.SPY;
  if (!spy) throw Error('Include SPY and at least one stock');
  const begin = spy.findIndex((b) => b.tradeDate === days[0]);
  if (begin < 51) throw Error('SPY needs 51 warm-up sessions');
  const returns = industryReturns(
    raw,
    spy.slice(begin - 50, begin + days.length).map((b) => b.tradeDate),
  );
  const cfg = {
    from,
    to,
    capital: Number(a.capital ?? 100000),
    partial: true,
    strategy: relaxed,
    strategyVersion: 'Relaxed Long 3/20',
  };
  const out = {
    version: '2.5',
    cfg,
    simulation,
    industry: {
      source: 'Kenneth French 12 Industry Portfolios – daily value-weighted',
      sha256: checksum(raw),
      mapping: labels ?? 'prior-50-day excess-return correlation',
    },
    coreMetadata: core.metadata,
    sets: {},
  };
  const execute = (key, title, series, universe = {}) => {
    progress(title);
    const runs = runSet(series, { ...cfg, universe }, returns, labels, simulation);
    out.sets[key] = { title, runs };
  };
  execute('core', '原有固定股票池', core.series);
  if (a.quotes) {
    progress('核對歷史樣本覆蓋');
    const pool = await panel(a.quotes, await snapshot(), from, to, !!a['allow-incomplete']);
    const { series, universe, metadata, audit, coverage, rosterChecksum } = pool;
    out.panel = { metadata, audit, coverage, rosterChecksum };
    const history = { ...series, SPY: spy };
    if (core.series.QQQ) history.QQQ = core.series.QQQ;
    execute('history', '歷史成分樣本', history, universe);
    const expanded = mergeCore(core.series, pool, cfg);
    execute('expanded', '合併股票池', expanded.series, expanded.universe);
  }
  return out;
}
