import { variants } from './strategies27.mjs';
import { runPortfolio, checkDate } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export function window27(series, { from, to, universe = {}, capital = 100000, synthetic = false }) {
  const results = {};
  let benchmarks, breadth, audit;
  for (const [variant, label] of Object.entries(variants)) {
    const r = runPortfolio(series, {
      from,
      to,
      universe,
      capital,
      synthetic,
      partial: true,
      variant,
      lab: { rules: { regime: true } },
      strategy: relaxed,
    });
    if (!benchmarks) {
      benchmarks = r.benchmarks;
      breadth = r.curve.map(({ date, breadth }) => ({ date, ...breadth }));
      audit = {
        sources: r.sources,
        costs: r.costs,
        params: r.params,
        engineVersion: r.engineVersion,
        executionMode: r.executionMode,
      };
    }
    const filled = r.signals.filter((x) => x.status === 'filled');
    const breakouts = filled.filter((x) => x.setup === 'breakout').length;
    results[variant] = {
      label,
      ...r.summary,
      breakouts,
      pullbacks: filled.length - breakouts,
      signals: r.signals.length,
      blockedByBreadth: r.signals.filter((x) => x.status === 'breadth').length,
      ambiguous: r.execution.events.length,
      reconciled: r.accounting.reconciled,
      equity: r.curve.map((x) => x.equity),
    };
  }
  return {
    from: breadth[0].date,
    to: breadth.at(-1).date,
    capital,
    benchmarks,
    breadth,
    results,
    audit,
  };
}
export function select27(train) {
  const ranked = Object.entries(train.results)
    .filter(([, v]) => v.count >= 10 && Number.isFinite(v.sharpe))
    .sort((a, b) => b[1].sharpe - a[1].sharpe);
  return { choice: ranked[0]?.[0] ?? 'control', fallback: !ranked.length };
}
export function windows(from, to, split) {
  const days = getUsTradingDays(checkDate(from), checkDate(to), 20001);
  if (days.at(-1) < to && days.length === 20001) throw Error('Window too long');
  const n = split ? days.findIndex((x) => x >= checkDate(split)) : Math.floor(days.length * 0.7);
  if (n < 20 || days.length - n < 20) throw Error('訓練及測試期各需至少 20 個交易日。');
  return [
    { from: days[0], to: days[n - 1] },
    { from: days[n], to: days.at(-1) },
  ];
}
export function compareBook(book, split) {
  const [a, b] = windows(book.from, book.cursor, split);
  const run = (dates) =>
    window27(book.series, { ...dates, capital: book.capital, synthetic: book.mode === 'demo' });
  const train = run(a);
  const choice = select27(train);
  return { train, ...choice, test: run(b), type: book.mode === 'demo' ? 'demo' : 'fixed' };
}
