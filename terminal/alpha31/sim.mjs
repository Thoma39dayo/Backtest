import { entryTerms } from '../../server/modules/backtest/backtest-engine.ts';
import { etf30, target30 } from '../core30.mjs';
import { reject30 } from '../rank30.mjs';
import { params, corr, mean } from './tape.mjs';
export const sum = (a, f = (x) => x) => a.reduce((s, x, i) => s + f(x, i), 0);
export const key = (q, date) => q.symbol + '/' + date;
// Recompute the top half and the P percentiles after deleting one member.
// Midrank counts include half a tie. Other companies' raw returns are unchanged.
export function without(q, removed) {
  if (!removed) return q;
  const size = q.size - 1;
  if (size < 2) throw Error('Small cross-section');
  const weights = [0.45, 0.25, 0.2, 0.1];
  const pct = ['momentum', 'trend', 'nearHigh', 'liquidity'];
  const score = sum(['rs', 'efficiency', 'distance', 'dollars'], (k, i) => {
    const sub = q[k] > removed[i + 1] ? 1 : q[k] === removed[i + 1] ? 0.5 : 0;
    return (weights[i] * (q[pct[i]] * size - 100 * sub)) / (size - 1);
  });
  return { ...q, size, score, rsRank: q.rsRank - Number(q.rsRank > removed[0]) };
}
const score = (q, c) =>
  c.screen === 'B'
    ? q.rs
    : c.tilt?.length
      ? 0.75 * q.score + 0.25 * mean(c.tilt.map((k) => q[k]))
      : q.score;
export function simulation({ days, history }, cfg = {}, cost = 5, from = 2021, to = 2024) {
  const slip = cost / 10000,
    positions = new Map(),
    trades = [],
    curve = [],
    decisions = [],
    adds = [];
  let balance = 1e5,
    peak = balance,
    etf = null,
    coreNet = 0,
    coreFee = 0,
    pending = [],
    state = 'range',
    stale = 0,
    writes = 0,
    checks = 0;
  const quote = (p, t, field) => history[p.symbol][t]?.[field] ?? p.last;
  const mark = (t, f) => {
    let gross = 0,
      equity = balance,
      risk = 0;
    for (const p of positions.values()) {
      const price = quote(p, t, f);
      gross += price * p.qty;
      equity += p.qty * (price - p.avg);
      risk += p.qty * Math.max(0, price - p.stop * (1 - slip));
    }
    const core = etf?.gross ?? 0;
    if (!Number.isFinite(equity + gross + core + risk) || gross + core > equity + 1e-5 || equity <= 0)
      throw Error('Funding ' + days[t].date);
    checks++;
    return { gross, equity, core, risk };
  };
  const sell = (p, t, price, reason, fraction = 1) => {
    const q = p.qty * fraction,
      fill = price * (1 - slip),
      net = q * (fill - p.avg);
    balance += net;
    p.pnl += net;
    p.cost += q * price * slip;
    p.qty -= q;
    if (fraction !== 1) return;
    const { symbol, signalDate, entryDate, pnl, cost, setup, sector, initialRisk, added, mfe, mae } = p;
    trades.push({
      symbol,
      signalDate,
      entryDate,
      exitDate: days[t].date,
      pnl,
      cost,
      setup,
      sector,
      reason,
      initialRisk,
      added,
      mfe,
      mae,
      r: pnl / initialRisk,
      hold: t - p.t + 1,
      riskPct: p.riskPct,
      totalRisk: p.totalRisk,
      committedR: pnl / p.totalRisk,
    });
    positions.delete(symbol);
  };
  for (let t = 0; t < days.length; t++) {
    const d = days[t],
      date = d.date;
    if (d.year < from || d.year > to) continue;
    const first = days[t - 1]?.year !== d.year,
      last = days[t + 1]?.year !== d.year;
    const c = cfg.byYear?.[d.year] ?? cfg,
      base = c.regime ?? 'state',
      exit = c.exit ?? 'legacy',
      guard = c.guard || c.add;
    if (first) {
      etf = c.core ? etf30(slip) : null;
      state = 'range';
      pending = [];
    }
    for (const p of positions.values()) {
      const b = history[p.symbol][t];
      if (!b) {
        stale++;
        p.exit = 'missing';
        continue;
      }
      p.mfe = Math.max(p.mfe, (b.o - p.entry) / p.unit);
      p.mae = Math.min(p.mae, (b.o - p.entry) / p.unit);
      if (p.exit || b.o <= p.stop) sell(p, t, b.o, b.o <= p.stop ? 'gap' : p.exit);
    }
    const prices = (x) => (c.single != null ? [x[c.single]] : x);
    if (etf) {
      const target = c.weights ? c.weights[t] : (c.weight ?? target30(c.core, state));
      balance += etf.open(prices(d.open), mark(t, 'o'), target, date);
    }
    for (const order of pending) {
      const { q, add } = order,
        s = q.symbol,
        b = history[s][t],
        p = positions.get(s);
      order.status = 'gap';
      if (!b || !b.active) {
        order.status = 'unavailable';
        continue;
      }
      const price = b.o * (1 + slip);
      if (
        add &&
        (!p ||
          p.added >= 2 ||
          price <= p.lastBuy ||
          b.o * (1 - slip) <= p.avg ||
          b.o <= order.confirm ||
          b.o <= p.stop)
      )
        continue;
      const terms = add
        ? { stop: p.stop, riskPerUnit: price - p.stop }
        : entryTerms('LONG', q.stop, b.o, price, params);
      if (!terms || terms.stop >= b.o) continue;
      if (!add && positions.size >= (c.slots ?? 5)) {
        order.status = 'slots';
        continue;
      }
      if (c.excluded?.has(key(q, order.date))) {
        order.status = 'omitted';
        continue;
      }
      const { gross, equity, core, risk } = mark(t, 'o');
      const limit = c.core === 'adaptive' && state === 'range' ? 0.2 : (c.cap ?? 0.35);
      const room = (cap, used) => (cap * equity - used) / (price + cap * (price - b.o));
      const draw = 1 - equity / peak,
        reduce = guard ? (draw >= 0.15 ? 0.25 : draw >= 0.08 ? 0.5 : 1) : 1;
      const budget =
        equity * (c.risk ?? 0.005) * (state !== 'bull' ? 0.5 : 1) * reduce * (add ? 0.5 : 1);
      let qty = Math.min(
        budget / terms.riskPerUnit,
        room(limit, gross),
        (equity - gross - core) / price,
      );
      if (qty * price < 1e-5) {
        order.status = 'capital';
        continue;
      }
      if (guard) {
        const returns = (name) => Array.from(history[name].slice(t - 40, t), (bar) => bar?.r ?? 0);
        const sample = returns(s);
        let related = 0,
          sector = 0;
        for (const pos of positions.values()) {
          const val = pos.qty * quote(pos, t, 'o');
          if (pos.sector === q.sector) sector += val;
          if (
            pos.symbol === s ||
            t < 40 ||
            !history[pos.symbol][t - 1] ||
            history[pos.symbol][t - 1].run < 41 ||
            corr(sample, returns(pos.symbol)) >= 0.7
          )
            related += val;
        }
        qty = Math.min(
          qty,
          room(0.15, (p?.qty ?? 0) * b.o),
          room(0.25, sector),
          room(0.25, related),
          (0.02 * equity - risk) / (price - terms.stop * (1 - slip) + 0.02 * (price - b.o)),
        );
        if (qty * price < 1e-5) {
          order.status = 'risk';
          continue;
        }
      }
      order.status = 'filled';
      const cashRisk = qty * terms.riskPerUnit;
      if (add) {
        p.avg = (p.qty * p.avg + price * qty) / (p.qty + qty);
        p.qty += qty;
        p.added++;
        p.lastBuy = price;
        p.cost += qty * (price - b.o);
        p.totalRisk += cashRisk;
        const after = mark(t, 'o');
        if (after.risk > after.equity * 0.02 + 1e-5) throw Error('Addition risk');
        adds.push({
          date,
          s,
          price,
          qty,
          avg: p.avg,
          stop: p.stop,
          positionRisk: p.qty * (b.o - p.stop * (1 - slip)),
          openRisk: after.risk / after.equity,
        });
      } else {
        positions.set(s, {
          symbol: s,
          signalDate: order.date,
          entryDate: date,
          setup: c.setup ?? q.kinds[0],
          sector: q.sector,
          t,
          avg: price,
          entry: price,
          lastBuy: price,
          qty,
          unit: terms.riskPerUnit,
          initialRisk: cashRisk,
          totalRisk: cashRisk,
          riskPct: (100 * cashRisk) / equity,
          stop: terms.stop,
          level: q.level,
          pnl: 0,
          cost: qty * (price - b.o),
          mfe: 0,
          mae: 0,
          added: 0,
          q,
        });
      }
      mark(t, 'o');
    }
    pending = [];
    for (const p of positions.values()) {
      const b = history[p.symbol][t];
      if (!b) {
        if (last) {
          writes++;
          sell(p, t, 0, 'writeoff');
        }
        continue;
      }
      p.last = b.c;
      const target = p.entry + 3 * p.unit;
      const activate = () => {
        if (exit !== 'BE') sell(p, t, target, 'trim', 0.15);
        p.stop = Math.max(p.stop, p.entry);
        p.trim = true;
        p.mfe = Math.max(p.mfe, 3);
      };
      if (!p.trim && exit !== 'none' && b.o >= target) activate();
      if (b.l <= p.stop) {
        p.mae = Math.min(p.mae, (p.stop - p.entry) / p.unit);
        sell(p, t, p.stop, 'stop');
        continue;
      }
      p.mae = Math.min(p.mae, (b.l - p.entry) / p.unit);
      if (!p.trim && exit !== 'none' && b.h >= target) {
        activate();
        if (b.l <= p.stop) {
          sell(p, t, p.stop, 'reversal');
          continue;
        }
      }
      p.mfe = Math.max(p.mfe, (b.h - p.entry) / p.unit);
      if (last) {
        sell(p, t, b.c, 'year');
        continue;
      }
      const bars = history[p.symbol],
        trail = bars.slice(Math.max(p.t, t - 21), t + 1);
      if (!b.active) p.exit = 'removed';
      else if (exit === 'atr') p.stop = Math.max(p.stop, b.c - 2.5 * b.atr);
      else if (exit === 'chandelier')
        p.stop = Math.max(p.stop, Math.max(...trail.map((z) => z.h)) - 3 * b.atr);
      else if (exit === 'time' && t - p.t >= 9 && b.c < p.entry + 0.5 * p.unit) p.exit = 'stagnant';
      else if (exit === 'failed' && p.setup === 'volumeBreak' && t - p.t < 5 && b.c < p.level)
        p.exit = 'failed';
      else if (b.c < b[exit === 'ema10' ? 'e10' : exit === 'ema20' ? 'e20' : 'e9']) p.exit = 'ema';
      if (b.c <= p.stop) p.exit = 'trailing';
      if (!c.add || p.exit || p.added >= 2 || b.c <= p.lastBuy || d[base] === 'bear' || t < 5) continue;
      const prev = bars.slice(t - 5, t);
      if (prev.filter(Boolean).length !== 5) continue;
      const hi = Math.max(...prev.map((x) => x.h)),
        lo = Math.min(...prev.map((x) => x.l)),
        channel =
          t >= 20 ? Math.max(...Array.from(bars.slice(t - 20, t), (x) => x?.h ?? Infinity)) : Infinity;
      const confirm = {
        confirm: b.c > b.e9 && b.c > bars[t - 1].h,
        breakout: b.c > channel,
        consolidate: hi / lo < 1.06 && b.c > hi,
        r1: b.c >= p.entry + (1 + p.added) * p.unit,
        r2: b.c >= p.entry + (2 + p.added) * p.unit,
      };
      if (confirm[c.add])
        pending.push({
          q: p.q,
          add: true,
          date,
          confirm:
            c.add === 'r1' || c.add === 'r2'
              ? p.entry + (Number(c.add[1]) + p.added) * p.unit
              : c.add === 'confirm'
                ? bars[t - 1].h
                : c.add === 'breakout'
                  ? channel
                  : hi,
        });
    }
    if (etf) {
      balance += etf.close(prices(d.close), last, date);
      if (last) {
        coreNet += etf.net;
        coreFee += etf.cost;
      }
    }
    const m = mark(t, 'c');
    peak = Math.max(peak, m.equity);
    state = d[base];
    curve.push({
      t,
      date,
      equity: m.equity,
      stock: m.gross / m.equity,
      core: m.core / m.equity,
      risk: m.risk / m.equity,
      dd: 1 - m.equity / peak,
      state,
      etf: coreNet + (!last && etf ? etf.net : 0),
    });
    if (last && Math.abs(balance - 1e5 - coreNet - sum(trades, (x) => x.pnl)) > 1e-5)
      throw Error('Annual ledger ' + date);
    if (c.passive) continue;
    const queue = [];
    for (const orig of d.signals) {
      if (orig.symbol === c.omit) continue;
      const q = c.omit ? without(orig, d.cross[c.omit]) : orig;
      if (c.setup ? !q.kinds.includes(c.setup) : !q.base) continue;
      const status = positions.has(q.symbol)
        ? 'held'
        : state === 'bear' && !c.allowBear
          ? 'bear'
          : (reject30(q, c.screen ?? 'P') ?? (last ? 'year' : 'pending'));
      const order = { q, date, t, status, score: score(q, c) };
      if (!Number.isFinite(order.score)) throw Error('Nonfinite rank');
      decisions.push(order);
      if (status === 'pending') queue.push(order);
    }
    pending.push(
      ...queue.sort((a, b) => b.score - a.score || a.q.symbol.localeCompare(b.q.symbol, 'en')),
    );
  }
  if (positions.size || !curve.length || decisions.some((o) => o.status === 'pending'))
    throw Error('Incomplete run');
  return { trades, curve, decisions, adds, coreNet, coreFee, stale, writes, checks };
}
