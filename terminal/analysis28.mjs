import { simulate } from './bootstrap.mjs';
import { round } from './portfolio.mjs';
import { strategies28 } from './walk28.mjs';

const sum = (rows, value) => rows.reduce((s, x) => s + value(x), 0);
const average = (rows, value) => (rows.length ? sum(rows, value) / rows.length : 0);
export function attribution(trades, key) {
  const groups = new Map();
  for (const trade of trades) {
    const name = trade[key];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(trade);
  }
  return [...groups]
    .map(([name, t]) => ({
      name,
      n: t.length,
      winPct: round(100 * average(t, (x) => (x.pnl > 0 ? 1 : 0))),
      pnl: round(sum(t, (x) => x.pnl)),
      avgR: round(
        average(t, (x) => x.r),
        3,
      ),
    }))
    .sort((a, b) => b.pnl - a.pnl);
}
// Reorder the same trade outcomes. Only the losing streak is measured here;
// overlapping trades are represented by the daily block bootstrap instead.
export function streaks(trades, paths = 5000, seed = 2801) {
  const losses = trades.map((t) => t.pnl < 0);
  let state = seed;
  const trials = [];
  for (let p = 0; p < paths; p++) {
    const draw = losses.slice();
    let high = 0,
      current = 0;
    for (let i = draw.length - 1; i >= 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 4294967296) * (i + 1));
      const v = draw[j];
      draw[j] = draw[i];
      current = v ? current + 1 : 0;
      high = Math.max(high, current);
    }
    trials.push(high);
  }
  trials.sort((a, b) => a - b);
  return [5, 50, 95].map((p) => trials[Math.ceil((paths * p) / 100) - 1]);
}
export function metrics28(parts, capital) {
  const curve = [],
    trades = [],
    returns = [];
  let last = capital,
    peak = capital,
    dd = 0,
    matched = capital,
    matchedPeak = capital,
    matchedDD = 0;
  for (const part of parts) {
    if (
      part.initial !== last ||
      !part.accounting.reconciled ||
      Math.abs(part.metrics.finalEquity - part.initial - sum(part.trades, (t) => t.pnl)) > 0.0051
    )
      throw Error('Unreconciled validation balance');
    for (const pt of part.curve) {
      const prev = curve.at(-1);
      if (prev && prev.date >= pt.date) throw Error('Duplicate or out-of-order sessions');
      if (prev) matched *= 1 + (prev.grossPct / 100) * (pt.spy / prev.spy - 1);
      matchedPeak = Math.max(matchedPeak, matched);
      matchedDD = Math.max(matchedDD, 1 - matched / matchedPeak);
      const pnl = pt.equity - last;
      returns.push(pnl / last);
      last = pt.equity;
      peak = Math.max(peak, last);
      dd = Math.max(dd, 1 - last / peak);
      curve.push({
        ...pt,
        pnl,
        priorState: prev?.state ?? 'start',
        matched: round(matched),
        drawdown: round(100 * (1 - last / peak)),
      });
    }
    trades.push(...part.trades);
  }
  if (
    !curve.length ||
    curve.length < 2 ||
    Math.abs(last - capital - sum(trades, (t) => t.pnl)) > 0.0051 * parts.length
  )
    throw Error('Validation total mismatch');
  const mean = average(returns, (x) => x),
    sd = Math.sqrt(sum(returns, (x) => (x - mean) ** 2) / (returns.length - 1));
  const gains = sum(trades, (t) => Math.max(t.pnl, 0)),
    loss = -sum(trades, (t) => Math.min(t.pnl, 0));
  const cagr = 100 * ((last / capital) ** (252 / curve.length) - 1);
  const sharpe = sd > 1e-12 ? (Math.sqrt(252) * mean) / sd : null;
  const pf = loss ? gains / loss : gains ? 'Infinity' : null;
  const exposure = average(curve, (p) => p.grossPct);
  const summary = {
    finalEquity: last,
    returnPct: round(100 * (last / capital - 1)),
    cagr: round(cagr),
    dd: round(100 * dd),
    sharpe: sharpe == null ? null : round(sharpe),
    pf: typeof pf === 'number' ? round(pf) : pf,
    count: trades.length,
    win: trades.length ? round(100 * average(trades, (t) => (t.pnl > 0 ? 1 : 0))) : null,
    exposure: round(exposure),
    cash: round(100 - exposure),
    flat: curve.filter((t) => t.grossPct === 0).length,
    days: curve.length,
    costs: round(sum(parts, (x) => x.metrics.costs)),
    ambiguous: sum(parts, (x) => x.ambiguous),
    matched: round(100 * (matched / capital - 1)),
    matchedDD: round(100 * matchedDD),
    spy: round(100 * (curve.at(-1).spy / curve[0].spy - 1)),
  };
  const gates = [
    cagr >= 15,
    dd <= 0.15,
    sharpe !== null && sharpe >= 1,
    pf === 'Infinity' || (pf !== null && pf >= 1.5),
    trades.length >= 200,
  ];
  return { curve, trades, summary, gates };
}
export function analyse28(raw, { paths = 5000, seed = 2801 } = {}) {
  const { capital, folds } = raw;
  const result = {};
  for (const [key, name] of Object.entries(strategies28)) {
    const base = metrics28(
      folds.map((f) => f.samples[key][0]),
      capital,
    );
    const stress = metrics28(
      folds.map((f) => f.samples[key][1]),
      capital,
    );
    if (
      base.curve.length !== stress.curve.length ||
      base.curve.some((x, i) => x.date !== stress.curve[i].date)
    )
      throw Error('Mismatched stress sessions');
    const { curve, trades, summary, gates } = base;
    gates.push(stress.summary.finalEquity > capital);
    const simulation = simulate(curve, capital, { paths, seed, block: 20 });
    const regimes = ['bull', 'range', 'bear'].map((state) => {
      const days = curve.filter((x) => x.priorState === state);
      return {
        state,
        n: days.length,
        exposure: days.length ? round(average(days, (x) => x.grossPct)) : null,
        pnl: round(sum(days, (x) => x.pnl)),
        returnPct: round(100 * (days.reduce((v, d) => (v * d.equity) / (d.equity - d.pnl), 1) - 1)),
      };
    });
    const best = trades
      .filter((t) => t.pnl > 0)
      .sort((a, b) => b.pnl - a.pnl)
      .slice(0, 3);
    const concentration = {
      best,
      withoutTop3: round(sum(trades, (t) => t.pnl) - sum(best, (t) => t.pnl)),
      topNet:
        best.length && summary.finalEquity > capital
          ? round((100 * best[0].pnl) / (summary.finalEquity - capital))
          : null,
    };
    result[key] = {
      name,
      concentration,
      summary,
      stress: stress.summary,
      gates,
      simulation: { ...simulation, lossRun: streaks(trades, paths, seed) },
      regimes,
      curve: curve.map((p, i) => ({
        date: p.date,
        equity: p.equity,
        matched: p.matched,
        drawdown: p.drawdown,
        exposure: p.grossPct,
        stress: stress.curve[i].equity,
      })),
      attribution: Object.fromEntries(
        ['setup', 'symbol', 'reason', 'state'].map((k) => [k, attribution(trades, k)]),
      ),
    };
  }
  return {
    version: '2.8.1',
    sensitivity: raw.sensitivity,
    protocol: {
      variantA: 'control',
      variantB: 'dual',
      variantC: 'breadth',
      variantD: 'dual',
      slippagePct: [0.05, 0.1],
      commission: 0,
      entry: 'next_open',
      finalExit: 'end_of_window_close',
      riskPerTradePct: 0.5,
      maxExposurePct: 35,
      maximumPositions: 5,
      trainMinTrades: 20,
      trainMetric: 'Sharpe rounded to two decimals',
      annualSessions: 252,
      source: raw.metadata,
    },
    capital,
    type: raw.type,
    through: raw.through,
    unscored: raw.unscored ?? 0,
    result,
    folds: folds.map(({ train, test, samples }) => ({
      train,
      test,
      arms: Object.fromEntries(
        Object.entries(samples).map(([id, p]) => [id, p.map((el) => el.metrics.returnPct)]),
      ),
    })),
  };
}
