import { runPortfolio, round, checksum } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { annual29 } from './capital29.mjs';
import { readPrices } from './data.mjs';
import { panel } from './breadth.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const sum = (xs, f) => xs.reduce((s, t) => s + f(t), 0);
const mean = (xs, f) => (xs.length ? round(sum(xs, f) / xs.length, 4) : null);
const cases = [
  ['P', {}],
  ['slots', { slots: 100 }],
  ['capital', { strategy: { maxExposure: 100 } }],
  ['regime', { audit31: 'noRegime' }],
  ['range', { audit31: 'fullRange' }],
  ['rs', { audit31: 'noRS' }],
  ['noTrim', { strategy: { trimPct: 0 } }],
  ['ema20', { audit31: 'slowExit' }],
  ['free', { slip: 0 }],
  ['double', { slip: 0.1 }],
  ['strict', { strict: true }],
];
export async function audit31(load, verify = () => {}) {
  const plans = cases.map(([id, o]) => ({ id, o, balance: 100000, trades: [], days: [], counts: {} }));
  for (const [i, w] of annual29('2021-01-01', '2024-12-31').entries()) {
    const data = await load(w),
      rankCache = new Map();
    for (const p of plans) {
      const { o } = p;
      const r = runPortfolio(data.series, {
        ...w,
        universe: data.universe,
        capital: p.balance,
        variant: 'dual',
        partial: true,
        lab: { rules: { regime: true } },
        strategy: { ...relaxed, ...o.strategy },
        validation28: true,
        costs: { slippagePct: o.slip ?? 0.05 },
        slots: o.slots,
        strict: o.strict ?? false,
        audit31: o.audit31,
        research30: { screen: 'P', rankCache },
      });
      if (p.id === 'P' || p.id === 'double') verify(r, i, p.id);
      const equity = new Map(r.curve.map((d) => [d.date, d.equity]));
      for (const t of r.trades) {
        const start = r.curve.findIndex((d) => d.date === t.entryDate);
        const risk = t.quantity * (t.entryPrice - t.initialStop);
        const later = data.series[t.symbol].filter(
          (b) => b.tradeDate > t.exitDate && b.tradeDate <= w.to,
        );
        const after =
          t.reason === 'trailing_stop' && later.length >= 10
            ? 100 * (later[9].close / t.fills.at(-1).price - 1)
            : null;
        p.trades.push({
          ...t,
          riskPct: (risk / (equity.get(r.curve[start - 1]?.date) ?? p.balance)) * 100,
          after,
        });
      }
      for (const s of r.signals) p.counts[s.status] = (p.counts[s.status] ?? 0) + 1;
      p.days.push(...r.curve);
      p.balance = r.summary.finalEquity;
      console.log(w.from, p.id, p.balance);
    }
  }
  const key = (t) => t.symbol + '/' + t.signalDate;
  const base = plans[0];
  const cagr = (p) => 100 * ((p.balance / 100000) ** (252 / p.days.length) - 1);
  return plans.map((p) => {
    const { days, trades } = p,
      win = trades.filter((t) => t.pnl > 0),
      loss = trades.filter((t) => t.pnl < 0);
    const a = new Set(trades.map(key)),
      b = new Set(base.trades.map(key));
    let peak = 1e5,
      dd = 0;
    for (const d of days) {
      peak = Math.max(peak, d.equity);
      dd = Math.max(dd, 1 - d.equity / peak);
    }
    const after = trades.filter((t) => t.after != null);
    return {
      id: p.id,
      final: p.balance,
      cagr: round(cagr(p)),
      delta: round(cagr(p) - cagr(base)),
      dd: round(100 * dd),
      exposure: mean(days, (d) => d.grossPct),
      idle: mean(days, (d) => 100 - d.grossPct),
      flat: mean(days, (d) => 100 * Number(!d.positions)),
      riskPct: mean(trades, (t) => t.riskPct),
      ev: mean(trades, (t) => t.pnl),
      evR: mean(trades, (t) => t.r),
      winR: mean(win, (t) => t.r),
      lossR: mean(loss, (t) => t.r),
      trades: trades.length,
      cost: round(sum(trades, (t) => t.slippage)),
      counts: p.counts,
      added: trades.filter((t) => !b.has(key(t))).length,
      removed: base.trades.filter((t) => !a.has(key(t))).length,
      postExitN: after.length,
      postExit10: mean(after, (t) => t.after),
    };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { series } = await readPrices(process.argv[2]);
  const roster = JSON.parse(readFileSync(new URL('./members27.json', import.meta.url)));
  const old = process.argv[4]
    ? JSON.parse(readFileSync(process.argv[4])).plans.find((x) => x.id === 'P')
    : null;
  const out = await audit31(
    async (w) => {
      const data = await panel('backtest-local/cache24/quotes27', roster, w.from, w.to, true, true);
      data.series.SPY = series.SPY;
      return data;
    },
    (r, i, id) => {
      if (!old) return;
      const expected = old.runs[Number(id === 'double')].parts[i];
      if (
        checksum(expected.days.map((d) => d.equity)) !== checksum(r.curve.map((d) => d.equity)) ||
        checksum(expected.trades.map((t) => t.pnl)) !== checksum(r.trades.map((t) => t.pnl))
      )
        throw Error('V3.0 mismatch');
    },
  );
  writeFileSync(process.argv[3], JSON.stringify(out, null, 2), { flag: 'wx' });
}
