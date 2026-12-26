import { round, runPortfolio } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { screens30 } from './rank30.mjs';
import { readFileSync } from 'node:fs';
const calibration = JSON.parse(readFileSync(new URL('./calibration30.json', import.meta.url), 'utf8'));
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const gain = (v, b) => round(100 * (v / b - 1));
export function scan30(data, w) {
  const historical = !!data.universe;
  const r = runPortfolio(data.series, {
    ...w,
    universe: data.universe,
    synthetic: data.synthetic,
    paper: !historical,
    partial: true,
    variant: 'dual',
    lab: { rules: { regime: true } },
    strategy: relaxed,
    snapshot30: true,
  });
  const snap = r.snapshot;
  for (const x of snap.rows) {
    x.status = x.reason ?? (!x.setup ? 'waiting' : snap.state === 'bear' ? 'bear' : 'candidate');
    x.oldCandidate = !!(x.baseline && x.setup && snap.state !== 'bear');
  }
  return { ...snap, symbols: r.diagnostics.length };
}
export function metrics30(days, capital) {
  let peak = capital,
    prior = capital,
    dd = 0,
    last = '';
  const returns = [];
  for (const d of days) {
    if (
      d.date <= last ||
      !(d.equity > 0 && Number.isFinite(d.equity)) ||
      !(d.grossPct >= 0 && d.grossPct <= 100)
    )
      throw Error('Invalid V3 daily accounting');
    peak = Math.max(peak, d.equity);
    dd = Math.max(dd, 1 - d.equity / peak);
    returns.push(d.equity / prior - 1);
    prior = d.equity;
    last = d.date;
  }
  const n = days.length;
  if (n < 2) throw Error('Two sessions required');
  const mean = sum(returns, (x) => x) / n,
    sd = Math.sqrt(sum(returns, (x) => (x - mean) ** 2) / (n - 1));
  return {
    final: prior,
    returnPct: gain(prior, capital),
    dd: round(100 * dd),
    cagr: n >= 60 ? round(100 * ((prior / capital) ** (252 / n) - 1)) : null,
    sharpe: n >= 60 && sd > 1e-12 ? round((Math.sqrt(252) * mean) / sd) : null,
    exposure: round(sum(days, (d) => d.grossPct) / n),
  };
}
export function passive30(bench, dates, capital, slip, symbols) {
  const fee = slip / 100;
  const units = symbols.map((i) => capital / symbols.length / (bench[0].open[i] * (1 + fee)));
  return bench.map((q, j) => {
    const last = j === bench.length - 1;
    const gross = sum(symbols, (i) => q.close[i] * units[symbols.indexOf(i)]);
    return { date: dates[j], equity: round(gross * (last ? 1 - fee : 1)), grossPct: last ? 0 : 100 };
  });
}
export function analyse30(raw, snapshot) {
  const { plans, bench, ...study } = raw;
  const { capital, hasQQQ } = study;
  const dates = study.audits.flatMap((a) => a.states.map((s) => s.date));
  if (bench.length !== dates.length || snapshot.date !== dates.at(-1))
    throw Error('Misaligned V3 snapshot');
  const result = plans.map(({ runs, ...plan }) => {
    const [normal, stress] = runs.map((run) => {
      let prior = capital;
      const periods = run.parts.map((p) => {
        const final = p.days.at(-1).equity;
        const net = sum(p.trades, (t) => t.pnl);
        if (
          p.initial !== prior ||
          !Number.isFinite(net + p.core) ||
          Math.abs(final - prior - net - p.core) > 0.0051
        )
          throw Error('V3 carry mismatch');
        prior = final;
        return {
          start: p.days[0].date,
          end: p.days.at(-1).date,
          returnPct: gain(final, p.initial),
          net: round(net),
          core: round(p.core),
          count: p.trades.length,
        };
      });
      const days = run.parts.flatMap((p) => p.days);
      if (days.length !== dates.length || days.some((d, i) => d.date !== dates[i]))
        throw Error('Mismatched dates');
      const trades = run.parts.flatMap((p) => p.trades);
      const net = round(sum(trades, (t) => t.pnl)),
        core = round(sum(run.parts, (p) => p.core));
      const wins = trades.filter((t) => t.pnl > 0).length;
      const positive = sum(trades, (t) => Math.max(t.pnl, 0)),
        loss = -sum(trades, (t) => Math.min(t.pnl, 0));
      const summary = {
        ...metrics30(days, capital),
        net,
        core,
        count: trades.length,
        win: trades.length ? round((100 * wins) / trades.length) : null,
        pf: loss ? round(positive / loss) : positive ? 'Infinity' : null,
        cost: round(sum(run.parts, (p) => p.cost)),
        rounding: round(prior - capital - net - core),
      };
      return { days, trades, periods, summary };
    });
    return {
      ...plan,
      ...normal,
      stress: stress.summary,
      orders: runs[0].parts.flatMap((p) => p.orders),
    };
  });
  const benchmarks = (
    hasQQQ
      ? [
          ['SPY', [0]],
          ['QQQ', [1]],
          ['50/50', [0, 1]],
        ]
      : [['SPY', [0]]]
  ).map(([id, indices]) => {
    const days = passive30(bench, dates, capital, 0.05, indices);
    return {
      id,
      days,
      summary: metrics30(days, capital),
      stress: metrics30(passive30(bench, dates, capital, 0.1, indices), capital),
    };
  });
  const key = (t) => t.symbol + '/' + t.signalDate;
  const diff = (id, ref) => {
    const a = result.find((p) => p.id === id),
      b = result.find((p) => p.id === ref);
    const uniq = (x, y) => {
      const seen = new Set(y.trades.map(key));
      return x.trades.filter((t) => !seen.has(key(t)));
    };
    const added = uniq(a, b),
      removed = uniq(b, a);
    const change = round(a.summary.final - b.summary.final);
    const common = round(
      a.summary.net - b.summary.net - sum(added, (t) => t.pnl) + sum(removed, (t) => t.pnl),
    );
    return {
      id,
      ref,
      added,
      removed,
      common,
      change,
      core: round(a.summary.core - b.summary.core),
      pp: round((100 * change) / capital),
    };
  };
  const counts = Object.fromEntries(
    plans
      .filter((p) => p.screen && !p.core)
      .map((p) => {
        const counts = {};
        for (const part of p.runs[0].parts)
          for (const [k, v] of Object.entries(part.counts)) counts[k] = (counts[k] ?? 0) + v;
        return [p.id, counts];
      }),
  );
  return {
    ...study,
    snapshot,
    calibration,
    screens: screens30,
    counts,
    benchmarks,
    result,
    changes: [
      diff('P', 'B'),
      diff('Q', 'P'),
      diff('L', 'Q'),
      diff('L', 'B'),
      diff('SP', 'SB'),
      diff('DP', 'DB'),
      diff('SL', 'SB'),
      diff('DL', 'DB'),
      diff('SL', 'S'),
      diff('DL', 'D'),
      diff('DL', 'SL'),
    ],
    protocol: {
      entry: 'next_open',
      riskPct: 0.5,
      slots: 5,
      commission: 0,
      cashRate: 0,
      slippagePct: [0.05, 0.1],
      fixed: [60, 35],
      adaptive: { bull: [60, 35], range: [40, 20], bear: [15, 0] },
      annualSettlement: true,
    },
  };
}
