import { runPortfolio, round, checksum, checkDate } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export const strategies28 = {
  A: '市況回調',
  B: '雙策略 + RS',
  C: '雙策略 + RS + 寬度',
  D: '逐段調參 · 雙策略',
};
export const arms = { A: 'control', B: 'dual', C: 'breadth' };
const grid = [2.5, 3, 3.5].flatMap((adrMin) => [15, 20, 25].map((gainMin1m) => ({ adrMin, gainMin1m })));
const distance = (x) => Math.abs(x.adrMin - 3) * 2 + Math.abs(x.gainMin1m - 20) / 5;
export function choose28(scores) {
  const candidates = scores.filter((x) => x.count >= 20 && Number.isFinite(x.sharpe));
  candidates.sort((a, b) => b.sharpe - a.sharpe || distance(a) - distance(b));
  const { adrMin, gainMin1m } = candidates[0] ?? relaxed;
  return { adrMin, gainMin1m, fallback: !candidates.length };
}
export function calendarFolds() {
  return [2021, 2022, 2023, 2024].map((year) => ({
    train: { from: year - 3 + '-01-01', to: year - 1 + '-12-31' },
    test: { from: year + '-01-01', to: year + '-12-31' },
  }));
}
export function rolling(from, to, train = 120, test = 60) {
  const dates = getUsTradingDays(checkDate(from), checkDate(to), 20001);
  if (
    !Number.isInteger(train) ||
    !Number.isInteger(test) ||
    train < 60 ||
    test < 20 ||
    dates.length < train + test ||
    dates.length === 20001
  )
    throw Error('請使用至少 60 日訓練、20 日測試，並確保日線足夠。');
  const folds = [];
  for (let i = train; i + test <= dates.length; i += test) {
    folds.push({
      train: { from: dates[i - train], to: dates[i - 1] },
      test: { from: dates[i], to: dates[i + test - 1] },
    });
  }
  if (folds.length > 32) throw Error('請將測試期加長至不多於 32 段。');
  return folds;
}
function validatePlan(folds) {
  if (!folds?.length) throw Error('No validation periods');
  let prior;
  for (const { train, test } of folds) {
    if (
      checkDate(train.from) > checkDate(train.to) ||
      train.to >= checkDate(test.from) ||
      test.from > checkDate(test.to) ||
      (prior &&
        (prior >= test.from ||
          getUsTradingDays(prior, test.from).some((d) => d > prior && d < test.from)))
    )
      throw Error('Overlapping or non-contiguous test periods');
    prior = test.to;
  }
}
export function runWindow(data, window, capital, variant, params, slippagePct, excludeEntry) {
  return runPortfolio(data.series, {
    ...window,
    capital,
    universe: data.universe,
    synthetic: data.synthetic,
    partial: true,
    variant,
    lab: { rules: { regime: true } },
    strategy: { ...relaxed, ...params },
    costs: { slippagePct },
    validation28: true,
    excludeEntry,
  });
}
function source(result, data) {
  return {
    first: result.first,
    last: result.last,
    checksum: checksum(result.sources),
    coverage: data.coverage,
    roster: data.rosterChecksum,
    excluded: data.audit
      ?.filter((x) => x.status === 'excluded')
      .map(({ symbol, reason }) => ({ symbol, reason })),
    warnings: result.warnings,
  };
}
function trainFold(data, dates, capital) {
  let audit;
  const scores = grid.map((params) => {
    const r = runWindow(data, dates, capital, 'dual', params, 0.05);
    audit ??= source(r, data);
    const { sharpe, count, returnPct, maxDrawdownPct } = r.summary;
    return { ...params, sharpe, count, returnPct, maxDrawdownPct };
  });
  return { audit, scores, choice: choose28(scores) };
}
export function sample(result) {
  if (!result.accounting.reconciled || result.curve.at(-1).positions)
    throw Error('Unreconciled validation period');
  const entries = new Map(
    result.signals.filter((s) => s.status === 'filled').map((s) => [s.symbol + '/' + s.date, s]),
  );
  const trades = result.trades.map((t) => {
    const signal = entries.get(t.symbol + '/' + t.signalDate);
    if (!signal || signal.fillDate !== t.entryDate || signal.date >= t.entryDate)
      throw Error('Invalid entry attribution');
    return {
      symbol: t.symbol,
      signalDate: t.signalDate,
      entryDate: t.entryDate,
      exitDate: t.exitDate,
      pnl: t.pnl,
      r: t.r,
      reason: t.reason,
      setup: signal.setup,
      state: signal.state,
    };
  });
  return {
    initial: result.capital,
    metrics: result.summary,
    trades,
    curve: result.curve.map(({ date, equity, grossPct, state, spy }) => ({
      date,
      equity,
      grossPct,
      state,
      spy,
    })),
    ambiguous: result.execution.events.length,
    accounting: result.accounting,
    costs: result.costs,
  };
}
export async function walk28(
  folds,
  load,
  { capital = 100000, log = () => {}, checkpoint = () => {} } = {},
) {
  validatePlan(folds);
  const balances = Object.fromEntries(Object.keys(strategies28).map((k) => [k, [capital, capital]]));
  const out = [];
  for (const [index, { train, test }] of folds.entries()) {
    log('訓練', train.from, train.to);
    const fitted = trainFold(await load(train), train, capital);
    const { adrMin, gainMin1m } = fitted.choice;
    log('鎖定參數', fitted.choice, '測試', test.from, test.to);
    const data = await load(test);
    const fold = { train: fitted, test: {}, samples: {} };
    for (const id of Object.keys(strategies28)) {
      const pair = [];
      for (const [j, slip] of [0.05, 0.1].entries()) {
        const r = runWindow(
          data,
          test,
          balances[id][j],
          arms[id] ?? 'dual',
          id === 'D' ? { adrMin, gainMin1m } : {},
          slip,
        );
        if (id === 'A' && !j) fold.test = source(r, data);
        if (r.first !== fold.test.first || r.last !== fold.test.last || r.first <= fitted.audit.last)
          throw Error('Misaligned test');
        balances[id][j] = r.summary.finalEquity;
        pair.push(sample(r));
      }
      fold.samples[id] = pair;
      log(
        id,
        pair.map((x) => x.metrics.returnPct),
      );
    }
    out.push(fold);
    await checkpoint(fold, index);
  }
  return { version: '2.8.1', capital, folds: out };
}
