import { checksum, round } from './portfolio.mjs';
import { sample } from './walk28.mjs';
import { simulate30 } from './tune30.mjs';
import { quotes30, etf30, target30 } from './core30.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
export const variants30 = [
  ['B', '原版 RS', 'B'],
  ['P', '只改排序', 'P'],
  ['Q', '綜合前 30%', 'Q'],
  ['L', '綜合排名及成交額', 'L'],
  ['SB', '固定核心＋原版', 'B', 'fixed'],
  ['SP', '固定核心＋排序', 'P', 'fixed'],
  ['SL', '固定核心＋新選股', 'L', 'fixed'],
  ['DB', '動態核心＋原版', 'B', 'adaptive'],
  ['DP', '動態核心＋排序', 'P', 'adaptive'],
  ['DL', '動態核心＋新選股', 'L', 'adaptive'],
  ['S', '固定核心＋現金', null, 'fixed'],
  ['D', '動態核心＋現金', null, 'adaptive'],
];
export function coreOnly30(quotes, curve, capital, mode, slip) {
  const etf = etf30(slip / 100);
  let state = 'range',
    equity = capital;
  const days = curve.map(({ date, state: next }, i) => {
    const q = quotes.get(date);
    equity += etf.open(q.open, { equity, gross: 0 }, target30(mode, state), date);
    equity += etf.close(q.close, i === curve.length - 1, date);
    state = next;
    const grossPct = round((100 * etf.gross) / equity);
    return {
      date,
      equity: round(equity),
      grossPct,
      corePct: grossPct,
      stockPct: 0,
      coreNet: round(etf.net),
    };
  });
  return {
    initial: capital,
    days,
    core: etf.net,
    orders: etf.orders,
    trades: [],
    cost: round(etf.cost),
  };
}
export async function replay30(
  windows,
  load,
  { capital = 100000, log = () => {}, onBaseline = () => {}, type = 'fixed' } = {},
) {
  const plans = variants30.map(([id, name, screen, core]) => ({
    id,
    name,
    screen,
    core,
    runs: [0.05, 0.1].map((slip) => ({ slip, capital, parts: [] })),
  }));
  const audits = [],
    bench = [];
  let last, hasQQQ;
  for (const [i, w] of windows.entries()) {
    const dates = getUsTradingDays(w.from, w.to, 20001);
    if (
      dates.length < 2 ||
      (last && (dates[0] <= last || getUsTradingDays(last, dates[0]).length !== 2))
    )
      throw Error('每段最少兩個交易日，時段不可重疊或跳日。');
    const data = await load(w);
    if (i && hasQQQ !== !!data.series.QQQ) throw Error('ETF set changed');
    hasQQQ = !!data.series.QQQ;
    const quotes = quotes30(data.series, dates);
    bench.push(...quotes.values());
    const rankCache = new Map();
    let digest, states;
    for (const p of plans) {
      log(w.from, p.id);
      for (const run of p.runs) {
        let part;
        if (!p.screen) part = coreOnly30(quotes, states, run.capital, p.core, run.slip);
        else {
          const r = simulate30(data, w, run.capital, p.screen, run.slip, { core: p.core, rankCache });
          const hash = checksum(r.sources);
          if (!digest) {
            digest = hash;
            states = r.curve.map(({ date, state }) => ({ date, state }));
            audits.push({
              first: r.first,
              last: r.last,
              states,
              hash,
              etfs: checksum([...quotes]),
              coverage: data.coverage,
              metadata: data.metadata,
              roster: data.rosterChecksum,
              warnings: r.warnings,
              symbols: r.diagnostics.length,
              excluded: data.audit
                ?.filter((x) => x.status === 'excluded')
                .map(({ symbol, reason }) => ({ symbol, reason })),
            });
          }
          if (digest !== hash || r.first !== dates[0] || r.last !== dates.at(-1))
            throw Error('Unmatched dataset');
          const taken = sample(r);
          if (p.id === 'B') await onBaseline(taken, i, run.slip);
          const counts = {};
          const signals = [];
          for (const s of r.signals) {
            counts[s.status] = (counts[s.status] ?? 0) + 1;
            if (run.slip === 0.05 && ['L', 'B'].includes(p.id))
              signals.push({
                date: s.date,
                symbol: s.symbol,
                status: s.status,
                setup: s.setup,
                rank: s.selection?.rank,
                rsRank: s.rsRank,
                score: s.selection?.score,
                queue: s.rank,
              });
          }
          part = {
            initial: r.capital,
            days: r.curve.map(({ date, equity, grossPct, corePct, stockPct, coreNet }) => ({
              date,
              equity,
              grossPct,
              corePct: corePct ?? 0,
              stockPct: stockPct ?? grossPct,
              coreNet: coreNet ?? 0,
            })),
            counts,
            signals,
            trades: taken.trades,
            core: r.core30?.net ?? 0,
            orders: r.core30?.orders ?? [],
            cost: r.summary.costs,
          };
        }
        const final = part.days.at(-1).equity;
        if (
          Math.abs(final - part.initial - part.core - part.trades.reduce((s, t) => s + t.pnl, 0)) >
          0.0051
        )
          throw Error('V3.0 ledger mismatch');
        run.parts.push(part);
        run.capital = final;
      }
    }
    last = dates.at(-1);
  }
  return { version: '3.0', type, capital, hasQQQ, audits, plans, bench };
}
