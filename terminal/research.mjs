import { runPortfolio, round } from './portfolio.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export const relaxed = { allowShort: false, adrMin: 3, gainMin1m: 20 };
const candidates = [
  ['Relaxed Long', {}],
  ['RS', { rs: true }],
  ['SPY EMA50', { market: true }],
  ['RS + SPY EMA50', { rs: true, market: true }],
];

export function compare(series, cfg, baseline, walk) {
  const configs = [
    ...candidates,
    ['保守成交', { strict: true }],
    [
      '保守成交及較高成本',
      {
        strict: true,
        costs: { slippagePct: 0.1, commissionPerOrder: 1, spreadPct: 0.05, borrowRateAnnualPct: 3 },
      },
    ],
  ];
  const scenarios = configs.map(([name, override], i) => {
    const r = i ? runPortfolio(series, { ...cfg, ...override }) : baseline;
    return {
      name,
      override,
      ...r.summary,
      unresolved: r.execution.events.filter((e) => e.resolution !== 'minute_resolved').length,
      reconciled: r.accounting.reconciled,
    };
  });
  const study = { scenarios };
  if (walk) study.forward = forward(series, cfg, walk);
  return study;
}

// Rolling training only. The test window starts flat, with historical indicators warmed.
export function forward(series, cfg, value) {
  if (!/^\d+,\d+$/.test(value)) throw Error('Use --walk trainDays,testDays');
  const [train, test] = value.split(',').map(Number);
  const days = getUsTradingDays(cfg.from, cfg.to, 20001);
  const n = Math.floor((days.length - train) / test);
  if (train < 2 || test < 2 || n < 1 || n > 256)
    throw Error('Choose 1 to 256 full train/test pairs with at least 2 sessions each');
  const folds = [];
  let equity = cfg.capital,
    fixed = cfg.capital,
    peak = equity,
    maxDD = 0;
  const curve = [];
  for (let i = train; i + test <= days.length; i += test) {
    const run = (start, end, id) =>
      runPortfolio(series, { ...cfg, ...candidates[id][1], from: days[start], to: days[end] });
    const scores = candidates.map(([name], id) => {
      const s = run(i - train, i - 1, id).summary;
      return { name, count: s.count, sharpe: s.sharpe };
    });
    let choice = 0,
      best = -Infinity;
    scores.forEach((s, id) => {
      if (s.count >= 10 && s.sharpe !== null && s.sharpe > best) {
        choice = id;
        best = s.sharpe;
      }
    });
    const selected = run(i, i + test - 1, choice);
    const base = choice === 0 ? selected : run(i, i + test - 1, 0);
    for (const point of selected.curve) {
      const level = (equity * point.equity) / cfg.capital;
      peak = Math.max(peak, level);
      maxDD = Math.max(maxDD, 100 * (1 - level / peak));
      curve.push({ date: point.date, equity: round(level) });
    }
    equity *= selected.summary.finalEquity / cfg.capital;
    fixed *= base.summary.finalEquity / cfg.capital;
    folds.push({
      trainFrom: days[i - train],
      trainTo: days[i - 1],
      from: days[i],
      to: days[i + test - 1],
      scores,
      choice: candidates[choice][0],
      fallback: best === -Infinity,
      count: selected.summary.count,
      returnPct: selected.summary.returnPct,
      baselinePct: base.summary.returnPct,
      warnings: selected.warnings,
    });
  }
  return {
    train,
    test,
    folds,
    curve,
    unused: days.length - train - test * n,
    returnPct: round(100 * (equity / cfg.capital - 1)),
    baselinePct: round(100 * (fixed / cfg.capital - 1)),
    maxDrawdownPct: round(maxDD),
  };
}
