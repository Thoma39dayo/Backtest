import changes from './aliases.json' with { type: 'json' };
export function linkRoster(original) {
  const out = structuredClone(original);
  for (const { old, now, date } of changes) {
    const a = out[old],
      b = out[now];
    if (
      a?.length !== 1 ||
      b?.length !== 1 ||
      b[0].from !== date ||
      a[0].to >= date ||
      (Date.parse(date) - Date.parse(a[0].to)) / 86400000 > 3
    )
      throw Error('Roster discontinuity ' + old);
    out[now][0].from = a[0].from;
    delete out[old];
  }
  return out;
}
import { corr } from '../alpha31/tape.mjs';
import { industryReturns } from '../features.mjs';
export function reopen(d) {
  return d.state === 'bear' && d.adaptive !== 'bear' ? 'range' : d.state;
}
// All industry series end at T-5. A neutral score avoids dropping short histories.
export function augment(tape, text) {
  const { days, history } = tape;
  const xs = industryReturns(
    text,
    days.map((d) => d.date),
  );
  const data = days.map((d) => xs.get(d.date));
  const market = days.map((d, i) => (i ? d.close[0] / days[i - 1].close[0] - 1 : 0));
  for (const [t, d] of days.entries()) {
    d.reopen = reopen(d);
    const past = t < 55 ? [] : data.slice(t - 54, t - 4);
    const sector = Array.from(
      { length: 12 },
      (_, j) => past.slice(-20).reduce((p, r) => p * (1 + r[j]), 1) - 1,
    );
    const rel = sector.map((_, j) => past.map((x, i) => x[j] - market[t - 54 + i]));
    for (const q of d.signals) {
      q.rotation = q.leader = q.dual = 50;
      const a = history[q.symbol];
      if (!q.base || t < 55 || a[t].run < 56) continue;
      const excess = a.slice(t - 54, t - 4).map((x, i) => x.r - market[t - 54 + i]);
      const rho = rel.map((x) => corr(x, excess));
      if (Math.max(...rho) <= 0) continue;
      const k = rho.indexOf(Math.max(...rho));
      q.rotation = (100 * sector.filter((x) => x < sector[k]).length) / 11;
      const spread = a[t - 5].c / a[t - 25].c - 1 - sector[k];
      q.leader = 50 + 50 * Math.tanh(spread / 0.1);
      q.dual = (q.rotation + q.leader) / 2;
    }
  }
}
export function baskets({ days, history }, lookback = 126) {
  const map = new Map();
  for (let t = lookback; t < days.length - 1; t++) {
    if (days[t].date.slice(0, 7) === days[t + 1].date.slice(0, 7)) continue;
    const list = [];
    for (const [symbol, a] of Object.entries(history)) {
      if (a[t]?.active && a[t].run > lookback && a[t - lookback] && a[t - 21])
        list.push({ symbol, score: a[t - 21].c / a[t - lookback].c - 1 });
    }
    list.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol, 'en'));
    map.set(t, list);
  }
  return map;
}
export function monthly(
  { days, history },
  book,
  bps,
  { n = 10, omit, excluded, seed } = {},
  from = 2021,
  to = 2024,
) {
  const slip = bps / 10000,
    held = new Map(),
    trades = [],
    curve = [];
  let cash = 100000,
    peak = cash,
    checks = 0,
    stale = 0,
    writes = 0;
  const sell = (p, price, date, reason) => {
    const proceeds = price * (1 - slip) * p.qty,
      pnl = proceeds - p.basis;
    cash += proceeds;
    trades.push({
      symbol: p.symbol,
      signalDate: p.signalDate,
      entryDate: p.entryDate,
      exitDate: date,
      entry: p.entry,
      exit: price * (1 - slip),
      qty: p.qty,
      pnl,
      cost: p.fee + price * slip * p.qty,
      reason,
    });
    held.delete(p.symbol);
  };
  for (let t = 0; t < days.length; t++) {
    const { year, date } = days[t];
    if (year < from || year > to) continue;
    const last = year !== days[t + 1]?.year;
    for (const p of held.values()) {
      const b = history[p.symbol][t];
      if (!b) {
        stale++;
        p.exit = 'missing';
        continue;
      }
      if (p.exit || book.has(t - 1)) sell(p, b.o, date, p.exit || 'month');
    }
    if (book.has(t - 1)) {
      const signalDate = days[t - 1].date;
      let pool = book
        .get(t - 1)
        .filter(
          (x) => x.symbol !== omit && !held.has(x.symbol) && !excluded?.has(x.symbol + '/' + signalDate),
        );
      if (seed != null) {
        for (let i = pool.length - 1; i > 0; i--) {
          seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
          const j = Math.floor((seed / 4294967296) * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
      }
      // A stale line remains funded until a tradable open. No replacement after observing gaps.
      const reserved = [...held.values()].reduce((s, p) => s + p.last * p.qty, 0);
      const amount = Math.max(0, 0.35 * (cash + reserved) - reserved) / n;
      for (const { symbol } of pool.slice(0, n)) {
        const b = history[symbol][t];
        if (!b?.active || !amount) continue;
        const qty = amount / b.o,
          basis = amount * (1 + slip);
        cash -= basis;
        held.set(symbol, {
          symbol,
          signalDate,
          entryDate: date,
          entry: b.o * (1 + slip),
          qty,
          basis,
          fee: amount * slip,
        });
      }
    }
    let gross = 0;
    for (const p of held.values()) {
      const b = history[p.symbol][t];
      if (last) {
        if (!b) writes++;
        sell(p, b?.c ?? 0, date, b ? 'year' : 'writeoff');
        continue;
      }
      if (b) {
        p.last = b.c;
        if (!b.active) p.exit = 'removed';
      }
      gross += p.qty * p.last;
    }
    const equity = cash + gross;
    if (!Number.isFinite(equity) || cash < 0 || equity <= 0) throw Error('Funding ' + date);
    if (last && Math.abs(equity - 100000 - trades.reduce((s, x) => s + x.pnl, 0)) > 1e-5)
      throw Error('Ledger ' + date);
    checks++;
    peak = Math.max(peak, equity);
    curve.push({ date, t, equity, stock: gross / equity, core: 0, dd: 1 - equity / peak });
  }
  return { trades, curve, stale, writes, checks };
}
