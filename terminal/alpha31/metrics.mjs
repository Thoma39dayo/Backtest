import { mean } from './tape.mjs';
import { sum } from './sim.mjs';
const sd = (a) => {
  const m = mean(a);
  return Math.sqrt(sum(a, (x) => (x - m) ** 2) / (a.length - 1));
};
export function stats(rets) {
  let peak = 1,
    e = 1,
    dd = 0;
  for (const r of rets) {
    e *= 1 + r;
    peak = Math.max(e, peak);
    dd = Math.max(dd, 1 - e / peak);
  }
  return {
    cagr: 100 * (e ** (252 / rets.length) - 1),
    ret: 100 * (e - 1),
    dd: dd * 100,
    sharpe: sd(rets) > 0 ? (Math.sqrt(252) * mean(rets)) / sd(rets) : null,
    vol: sd(rets) * Math.sqrt(252) * 100,
  };
}
export const returns = (curve) => curve.map((x, i) => x.equity / (curve[i - 1]?.equity ?? 100000) - 1);
export function summary(r) {
  const { trades: a, curve: d, coreNet, coreFee, checks, stale, writes } = r;
  const w = a.filter((t) => t.pnl > 0),
    l = a.filter((t) => t.pnl < 0),
    p = (x) => x.pnl;
  const stock = sum(a, p),
    fees = sum(a, (t) => t.cost),
    mfe = sum(a, (t) => t.mfe),
    final = d.at(-1).equity;
  const sorted = w.map(p).sort((a, b) => b - a);
  const avg = (a, f) => mean(a.map(f)),
    util = 100 * avg(d, (x) => x.stock + x.core);
  const pnl = sum(w, p),
    loss = -sum(l, p);
  if (Math.abs(final - 1e5 - stock - coreNet) > 1e-5 || !Number.isFinite(final + fees + coreFee))
    throw Error('Ledger failed');
  return {
    ...stats(returns(d)),
    final,
    util,
    stockPct: 100 * avg(d, (x) => x.stock),
    idle: 100 - util,
    flat: 100 * avg(d, (x) => +(x.stock + x.core === 0)),
    openRisk: 100 * avg(d, (x) => x.risk),
    entryRisk: avg(a, (t) => t.riskPct),
    stock,
    etf: coreNet,
    cash: 0,
    stockGross: stock + fees,
    etfGross: coreNet + coreFee,
    stockCost: fees,
    etfCost: coreFee,
    cost: fees + coreFee,
    trades: a.length,
    ev: avg(a, p),
    pf: loss ? pnl / loss : null,
    winRate: a.length ? (w.length / a.length) * 100 : null,
    evR: avg(a, (t) => t.r),
    winR: avg(w, (t) => t.r),
    lossR: avg(l, (t) => t.r),
    committedR: avg(a, (t) => t.committedR),
    hold: avg(a, (t) => t.hold),
    mfe: avg(a, (t) => t.mfe),
    mae: avg(a, (t) => t.mae),
    capture: mfe ? (100 * sum(a, (t) => t.r)) / mfe : null,
    winnerCapture: w.length ? (100 * sum(w, (t) => t.r)) / sum(w, (t) => t.mfe) : null,
    giveback: avg(w, (t) => t.mfe - t.r),
    top5: sum(sorted.slice(0, 5)),
    top5Pct: pnl ? (100 * sum(sorted.slice(0, 5))) / pnl : null,
    added: r.adds.length,
    signals: r.decisions.length,
    conversion: r.decisions.length ? (a.length * 100) / r.decisions.length : null,
    checks,
    stale,
    writes,
  };
}
// Constant initial ETF fraction each January, drifting within each year.
// Solve ex post for equal average invested capital. Descriptive benchmark only.
export function matched(tape, curve, cost, run) {
  const target = mean(curve.map((d) => d.stock + d.core)),
    slip = cost / 1e4;
  const weights = [],
    ratios = [];
  let start;
  for (const d of curve) {
    const x = tape.days[d.t];
    if (tape.days[d.t - 1]?.year !== x.year) start = x.open;
    ratios.push(tape.days[d.t + 1]?.year !== x.year ? 0 : mean(x.close.map((p, j) => p / start[j])));
    weights[d.t] =
      curve[ratios.length - 2]?.date.slice(0, 4) === d.date.slice(0, 4)
        ? Math.min(1, curve[ratios.length - 2].stock + curve[ratios.length - 2].core)
        : 0;
  }
  let lo = 0,
    hi = 1 / (1 + slip);
  for (let i = 0; i < 24; i++) {
    const w = (lo + hi) / 2;
    if (sum(ratios, (r) => (r ? (w * r) / (1 - w * (1 + slip) + w * r) : 0)) / curve.length < target)
      lo = w;
    else hi = w;
  }
  const test = (options) =>
    run(
      { core: 'fixed', passive: true, ...options },
      cost,
      +curve[0].date.slice(0, 4),
      +curve.at(-1).date.slice(0, 4),
    );
  const passive = test({ weight: lo }),
    fixed = summary(passive),
    lag = summary(test({ weights }));
  const daily = passive.curve.map((x) => x.equity);
  return {
    daily,
    weight: 100 * lo,
    fixed: fixed.cagr,
    passiveDD: fixed.dd,
    passiveSharpe: fixed.sharpe,
    matchedUse: fixed.util,
    lag: lag.cagr,
    lagUse: lag.util,
    lagCost: lag.cost,
    allocation: lag.cagr - fixed.cagr,
  };
}
const pct = (x, p) => x[Math.floor((x.length - 1) * p)];
export function bootstrap(a, reference = null, seed = 31027) {
  let state = seed;
  const out = [],
    dd = [],
    spread = [];
  for (let j = 0; j < 1000; j++) {
    const path = [],
      matchedPath = [];
    while (path.length < a.length) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const start = Math.floor((state / 2 ** 32) * a.length);
      for (let k = 0; k < 20 && path.length < a.length; k++) {
        path.push(a[(start + k) % a.length]);
        if (reference) matchedPath.push(reference[(start + k) % a.length]);
      }
    }
    const s = stats(path);
    out.push(s.cagr);
    dd.push(s.dd);
    if (reference) spread.push(s.cagr - stats(matchedPath).cagr);
  }
  out.sort((a, b) => a - b);
  dd.sort((a, b) => a - b);
  spread.sort((a, b) => a - b);
  return {
    excess05: pct(spread, 0.05),
    excess95: pct(spread, 0.95),
    p05: pct(out, 0.05),
    median: pct(out, 0.5),
    p95: pct(out, 0.95),
    dd95: pct(dd, 0.95),
    negative: out.filter((x) => x < 0).length / 10,
    over20: dd.filter((x) => x > 20).length / 10,
  };
}
export function periods(d, n) {
  let prev = 1e5;
  const out = {};
  for (const [k, rows] of Map.groupBy(d, (x) => x.date.slice(0, n))) {
    const end = rows.at(-1).equity;
    out[k] = 100 * (end / prev - 1);
    prev = end;
  }
  return out;
}
export function market(days, curve) {
  let recover = 0,
    fees = 0,
    bear = 0,
    flat = 0,
    recoverN = 0,
    bearN = 0,
    whipsaws = 0,
    flips = 0,
    protectedDays = 0;
  const a = returns(curve);
  for (let i = 1; i < curve.length; i++) {
    const p = curve[i - 1],
      t = p.t,
      b = days[t],
      spy = days[t + 1].close[0] / b.close[0] - 1;
    if (b.state === 'bear') {
      bear += a[i];
      bearN++;
      if (p.state === 'bear') protectedDays++;
    }
    if (b.recovery && days.slice(Math.max(0, t - 10), t).some((x) => x.state === 'bear')) {
      recover += a[i];
      recoverN++;
      if (p.state === 'bear') flat += spy;
    }
    if (i < 2 || p.state === curve[i - 2].state) continue;
    flips++;
    if (p.state === 'bear' || curve[i - 2].state !== 'bear') continue;
    const block = curve.slice(i, i + 5).findIndex((d) => d.state === 'bear');
    if (block < 0) continue;
    whipsaws++;
    // End this episode at reversal. Count each realised session once.

    fees += Math.min(0, sum(a.slice(i, i + 1 + block)));
  }
  return {
    bearN,
    bearSum: 100 * bear,
    protectedDays,
    recoverN,
    recoverSum: 100 * recover,
    blockedSpy: 100 * flat,
    flips,
    whipsaws,
    whipsawLoss: 100 * fees,
  };
}
