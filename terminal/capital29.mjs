import { runPortfolio, checksum, round, checkDate } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { sample } from './walk28.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

// Four fixed execution policies, each paired with zero and positive cash yield.
export const policies29 = [
  ['B', '原版 B', false, false],
  ['F', '強市加倉', true, false],
  ['G', '只在強市入場', false, true],
  ['FG', '強市加倉及過濾', true, true],
];
export function annual29(from, to) {
  const ds = getUsTradingDays(checkDate(from), checkDate(to), 20001);
  const buckets = Map.groupBy(ds, (d) => d.slice(0, 4));
  return [...buckets.values()].map((d) => ({ from: d[0], to: d.at(-1) }));
}
export function run29(data, window, capital, policy, slippagePct) {
  return runPortfolio(data.series, {
    ...window,
    capital,
    universe: data.universe,
    synthetic: data.synthetic,
    partial: true,
    variant: 'dual',
    lab: { rules: { regime: true } },
    strategy: relaxed,
    costs: { slippagePct },
    validation28: true,
    capital29: policy,
  });
}
export async function experiment29(
  windows,
  load,
  {
    capital = 100000,
    rate = 3,
    log = () => {},
    onBaseline = () => {},
    type = 'fixed',
    metadata = {},
  } = {},
) {
  if (!Number.isFinite(rate) || rate <= 0 || rate > 10 || !windows.length)
    throw Error('年息須大於 0 且不高於 10%，並提供測試時段。');
  const plans = policies29.flatMap(([code, name, expand, bullOnly]) =>
    [0, rate].map((yieldPct) => ({
      id: code + (yieldPct ? '+' : ''),
      name,
      expand,
      bullOnly,
      rate: yieldPct,
      runs: [0.05, 0.1].map((slip) => ({ slip, capital, parts: [] })),
    })),
  );
  const audits = [];
  let previous = null;
  for (const [i, w] of windows.entries()) {
    const dates = getUsTradingDays(checkDate(w.from), checkDate(w.to), 20001);
    if (
      dates.length < 2 ||
      (previous && (previous >= dates[0] || getUsTradingDays(previous, dates[0]).length !== 2))
    )
      throw Error('每段最少兩個交易日，日期須連續且不可重疊。');
    const data = await load(w);
    let digest;
    log('V2.9', w.from, w.to);
    for (const p of plans) {
      for (const run of p.runs) {
        const policy = { expand: p.expand, bullOnly: p.bullOnly, rate: p.rate, previous };
        const result = run29(data, w, run.capital, policy, run.slip);
        const hash = checksum(result.sources);
        if (!digest) {
          digest = hash;
          audits.push({
            first: result.first,
            last: result.last,
            checksum: hash,
            roster: data.rosterChecksum,
            coverage: data.coverage,
            excluded: data.audit
              ?.filter((x) => x.status === 'excluded')
              .map(({ symbol, reason }) => ({ symbol, reason })),
            symbols: result.diagnostics.length,
            warnings: result.warnings,
            costs: result.costs,
          });
        }
        if (hash !== digest || result.first !== dates[0] || result.last !== dates.at(-1))
          throw Error('Capital input mismatch');
        const part = sample(result);
        if (p.id === 'B') await onBaseline(part, i, run.slip, hash);
        part.interest = result.interest;
        part.curve.forEach((pt, j) => {
          pt.interest = result.curve[j].interest;
          pt.cash = result.curve[j].cash;
        });
        part.filtered = result.signals.filter((s) => s.status === 'not_bull').length;
        part.blocked = result.signals.filter((s) => s.status === 'exposure').length;
        run.parts.push(part);
        run.capital = part.metrics.finalEquity;
      }
    }
    previous = dates.at(-1);
  }
  return {
    version: '2.9',
    capital,
    rate,
    type,
    metadata,
    audits,
    plans,
    protocol: {
      execution: 'next_open',
      settle: 'window_close',
      basis: 'ACT/365',
      riskPct: 0.5,
      slots: 5,
      normalCap: 35,
      bullCap: 60,
      slippagePct: [0.05, 0.1],
    },
  };
}

const total = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const gain = (value, initial) => round(100 * (value / initial - 1));
const sumTrade = (xs) => total(xs, (t) => t.pnl);
export function summarize29(run, capital, rate) {
  let last = capital,
    peak = capital,
    drawdown = 0,
    matched = capital,
    deposit = capital,
    matchedPeak = capital,
    matchedDD = 0,
    credit = 0,
    net = 0;
  const daily = [],
    periods = [],
    returns = [];
  for (const part of run.parts) {
    const { initial, metrics, curve, trades, interest } = part;
    const trading = sumTrade(trades);
    const final = curve.at(-1)?.equity;
    if (
      !part.accounting.reconciled ||
      initial !== last ||
      final !== metrics.finalEquity ||
      !Number.isFinite(trading + interest + final) ||
      Math.abs(final - initial - trading - interest) > 0.0051 ||
      Math.abs(interest - total(curve, (d) => d.interest)) > 1e-6
    )
      throw Error('Capital ledger mismatch');
    for (const d of curve) {
      const prev = daily.at(-1);
      if (prev && prev.date >= d.date) throw Error('Non-increasing capital dates');
      const span = prev ? (Date.parse(d.date) - Date.parse(prev.date)) / 86400000 : 0;
      const periodRate = ((rate / 100) * span) / 365;
      if (
        !Number.isFinite(d.interest + d.grossPct + d.equity + d.cash + d.spy) ||
        Math.abs(d.cash - d.equity * (1 - d.grossPct / 100)) > 0.02 + d.equity * 0.000051 ||
        d.spy <= 0 ||
        d.equity <= 0 ||
        d.cash < 0 ||
        Math.abs(d.interest - (prev?.cash ?? 0) * periodRate) > 0.0001
      )
        throw Error('Invalid overnight cash credit');
      // Frictionless SPY reference uses only the exposure already known at the previous close.
      const allocation = prev ? prev.grossPct / 100 : 0;
      matched *= 1 + allocation * (prev ? d.spy / prev.spy - 1 : 0) + (1 - allocation) * periodRate;
      deposit *= 1 + periodRate;
      matchedPeak = Math.max(matchedPeak, matched);
      matchedDD = Math.max(matchedDD, 1 - matched / matchedPeak);
      peak = Math.max(peak, d.equity);
      drawdown = Math.max(drawdown, 1 - d.equity / peak);
      returns.push(d.equity / last - 1);
      daily.push({
        ...d,
        interest: round(d.interest, 6),
        matched: round(matched),
        cashOnly: round(deposit),
        dd: round(100 * (1 - d.equity / peak)),
      });
      last = d.equity;
    }
    net += trading;
    credit += interest;
    periods.push({
      from: curve[0].date,
      to: curve.at(-1).date,
      initial,
      final,
      returnPct: gain(final, initial),
      interest: round(interest),
      net: round(trading),
      count: trades.length,
      dd: metrics.maxDrawdownPct,
      exposure: metrics.avgGrossPct,
      blocked: part.blocked,
      filtered: part.filtered,
    });
  }
  if (
    !daily.length ||
    run.capital !== last ||
    Math.abs(last - capital - net - credit) > 0.0051 * periods.length
  )
    throw Error('Capital carry mismatch');
  const n = daily.length;
  const avg = total(returns, (x) => x) / n;
  const sd = Math.sqrt(total(returns, (r) => (r - avg) ** 2) / (n - 1));
  const trades = run.parts.flatMap((p) => p.trades);
  const gainSum = total(trades, (t) => Math.max(0, t.pnl)),
    loss = total(trades, (t) => Math.max(0, -t.pnl));
  const summary = {
    final: last,
    returnPct: gain(last, capital),
    cagr: n >= 60 ? round(100 * ((last / capital) ** (252 / n) - 1)) : null,
    dd: round(100 * drawdown),
    sharpe: n >= 60 && sd > 1e-12 ? round((Math.sqrt(252) * avg) / sd) : null,
    exposure: round(total(daily, (d) => d.grossPct) / n),
    peakExposure: Math.max(...daily.map((d) => d.grossPct)),
    flat: daily.filter((d) => d.grossPct === 0).length,
    net: round(net),
    interest: round(credit),
    costs: round(total(run.parts, (p) => p.metrics.costs)),
    rounding: round(last - capital - round(net) - round(credit)),
    count: trades.length,
    pf: loss ? round(gainSum / loss) : gainSum ? 'Infinity' : null,
    matched: gain(matched, capital),
    matchedDD: round(100 * matchedDD),
    gap: round((100 * (last - matched)) / capital),
    cashOnly: gain(deposit, capital),
    blocked: total(periods, (p) => p.blocked),
    filtered: total(periods, (p) => p.filtered),
  };
  return { summary, periods, daily, trades };
}
export function analyse29(raw) {
  const { plans, ...study } = raw;
  const { capital } = raw;
  const result = plans.map(({ runs, ...p }) => {
    const [base, stress] = runs.map((r) => summarize29(r, capital, p.rate));
    return { ...p, ...base, stress: stress.summary, stressPeriods: stress.periods };
  });
  const b = result[0];
  for (const x of result) {
    const pair = result.find((y) => y.expand === x.expand && y.bullOnly === x.bullOnly && y.rate === 0);
    x.delta = {
      trade: round(x.summary.net - b.summary.net),
      vsB: round(x.summary.final - b.summary.final),
      cashEffect: round(x.summary.final - pair.summary.final),
      reinvestment: round(x.summary.net - pair.summary.net),
    };
  }
  return { ...study, result, spy: gain(b.daily.at(-1).spy, b.daily[0].spy), days: b.daily.length };
}
