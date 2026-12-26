import { readFileSync as read, existsSync } from 'node:fs';
import { getUsTradingDays } from '../../server/modules/data-import/trading-calendar.ts';
import { createSignalScanner } from '../../server/modules/backtest/backtest-engine.ts';
import { defaults, checkDate, checksum } from '../portfolio.mjs';
import { relaxed } from '../research.mjs';
import { strength, intervals } from '../selection.mjs';
import { rank30 } from '../rank30.mjs';
import { features, industryReturns, industries, marketState } from '../features.mjs';
import { breakout } from '../strategies27.mjs';
import { readPrices } from '../data.mjs';
import { quotes30 } from '../core30.mjs';
export const params = { ...defaults, ...relaxed };
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function corr(a, b) {
  let x = mean(a),
    y = mean(b),
    xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 0; i < a.length; i++) {
    let u = a[i] - x,
      v = b[i] - y;
    xx += u * u;
    yy += v * v;
    xy += u * v;
  }
  return xx * yy ? xy / Math.sqrt(xx * yy) : 0;
}
export const tags = ['pullback', 'volumeBreak', 'vcp', 'tight', 'retest', 'early'];
export const factors = ['sectorRS', 'flow', 'compression', 'quality'];
function enrich(slice) {
  const scan = createSignalScanner(slice, params);
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i],
      p = slice[i - 1] ?? b;
    for (const n of [10, 20, 200])
      b['e' + n] = ((p['e' + n] ?? b.close) * (n - 1) + 2 * b.close) / (n + 1);
    b.e9 = scan.emaFast[i];
    b.e50 = scan.emaSlow[i];
    b.tr = Math.max(b.high, p.close) - Math.min(b.low, p.close);
    b.ret = b.close / p.close - 1;
    b.atr = ((p.atr ?? b.tr) * 13 + b.tr) / 14;
  }
  return scan;
}
function load(symbol, calendar, coverage) {
  const file = 'backtest-local/cache24/quotes31/' + symbol + '.csv',
    idx = new Map(),
    bars = [],
    active = new Set();
  if (existsSync(file))
    for (const line of read(file, 'utf8').trim().split('\n').slice(1)) {
      const [s, date, ...nums] = line.trim().split(','),
        [o, h, l, c, v, a] = nums.map(Number);
      if (!calendar.has(date)) continue;
      if (s !== symbol || idx.has(date) || bars.at(-1)?.tradeDate >= date)
        throw Error('Quote order ' + symbol + ' ' + date);
      if (!(
        Math.min(o, h, l, c, a) > 0 &&
        v >= 0 &&
        Number.isFinite(o + h + l + c + v + a) &&
        h >= Math.max(o, c) &&
        l <= Math.min(o, c)
      )) {
        coverage.invalid++;
        continue;
      }
      const k = a / c,
        prev = bars.at(-1);
      idx.set(date, bars.length);
      bars.push({
        tradeDate: date,
        open: o * k,
        high: h * k,
        low: l * k,
        close: a,
        volume: v,
        raw: c,
        run: prev && calendar.get(prev.tradeDate) + 1 === calendar.get(date) ? prev.run + 1 : 1,
      });
    }
  const scan = {
    emaSlow: [],
    inspect(i) {
      const b = bars[i];
      return b.chunk.inspect(i - b.start);
    },
  };
  for (let start = 0; start < bars.length;) {
    let end = start + 1;
    while (end < bars.length && bars[end].run > 1) end++;
    let part = enrich(bars.slice(start, end));
    for (let j = start; j < end; j++) {
      const b = bars[j];
      scan.emaSlow[j] = b.e50;
      Object.defineProperties(b, { chunk: { value: part }, start: { value: start } });
    }
    start = end;
  }
  return { symbol, slice: bars, scan, idx, active, lastBreak: null };
}
const scale = (x) => 50 + 50 * Math.tanh(x);
function signal(src, i, spy, si, returns, sector20, rank) {
  const a = src.slice,
    b = a[i],
    p = a[i - 1],
    x = src.scan.inspect(i);
  const bo = breakout(src, i, x, params),
    prior = src.lastBreak;
  if (bo.signal) src.lastBreak = { i, level: bo.high };
  if (!x.signal && (!x.stages.adr || b.close <= b.e50)) return;
  const pre = a.slice(i - 20, i),
    short = pre.slice(-5);
  const high = Math.max(...pre.map((z) => z.high)),
    up = b.close > high;
  const retest =
    prior &&
    i - prior.i <= Math.min(8, b.run - 1) &&
    b.low <= prior.level * 1.01 &&
    b.close > prior.level &&
    b.close > p.close &&
    a.slice(prior.i, i).every((z) => z.close >= prior.level * 0.98);
  const early =
    p.close <= p.e9 &&
    b.close > b.e9 &&
    b.e9 > b.e20 &&
    b.e20 > b.e50 &&
    b.close / a[i - 20].close < 1.2;
  if (!up && !x.signal && !retest && !early) return;
  const span = (r) => Math.max(...r.map((z) => z.high)) / Math.min(...r.map((z) => z.low)) - 1;
  const atrRatio = mean(short.map((z) => z.tr)) / mean(pre.map((z) => z.tr)) || 1;
  const width = span(short),
    shrink = width / (span(pre.slice(-10, -5)) || 1);
  const kinds = [
    x.signal,
    bo.signal,
    up && atrRatio < 0.8 && shrink < 1,
    up && width < 0.06,
    retest,
    early,
  ].flatMap((v, j) => (v ? [tags[j]] : []));
  if (!kinds.length) return;
  const f = features(src, i, spy, si, returns);
  const sector = f.sector ?? 'unknown',
    vs = f.sectorExcess;
  const lead = sector20.filter((v) => v < sector20[industries.indexOf(sector)]).length / 11;
  const volume = mean(pre.map((z) => z.volume)) || 1;
  const flow = scale(
    1 -
      mean(short.map((z) => z.volume)) / volume +
      (up ? (f.rvol ?? 1) - 1 : 0) +
      mean(a.slice(i - 4, i + 1).map((z) => Math.sign(z.ret) * Math.max(0, z.volume / volume - 1))),
  );
  const excess100 =
    b.run > 100 && si >= 100
      ? 100 * (b.close / a[i - 100].close - spy.slice[si].close / spy.slice[si - 100].close)
      : rank.excess50;
  const ext = b.close / b.e20 - 1;
  const level = retest && !up ? prior.level : high;
  return {
    symbol: src.symbol,
    kinds,
    base: !!(x.signal || bo.signal),
    level,
    stop:
      x.signal?.stopPrice ??
      bo.signal?.stopPrice ??
      Math.min(0.99 * b.close, Math.max(0.96 * b.close, b.low)),
    sector,
    ...rank,
    sectorRS: vs == null ? 50 : scale(vs / 6 + (rank.excess20 - vs) / 18 + lead - 0.5),
    flow,
    compression: scale(1 - atrRatio + 1 - shrink + (0.06 - width) * 6),
    quality: scale(
      (rank.excess20 + rank.excess50 + excess100) / 60 +
        (rank.excess20 - 0.4 * rank.excess50) / 18 +
        (b.e20 / b.e50 - 1) * 2 -
        8 * Math.max(0, ext - 0.12) -
        4 * Math.max(0, b.ret - 0.08),
    ),
  };
}
export async function build(file) {
  const { series } = await readPrices(file),
    roster = JSON.parse(read(new URL('../members27.json', import.meta.url)));
  const dates = getUsTradingDays('2018-01-01', '2024-12-31', 3000),
    calendar = new Map(getUsTradingDays('2017-01-01', dates.at(-1), 3000).map((d, i) => [d, i]));
  const coverage = {
    invalid: 0,
    missing: [],
    partial: {},
    years: {},
    members: Object.keys(roster).length,
    roster: checksum(roster),
    departed: 0,
    departedQuoted: 0,
  };
  const etfs = quotes30(series, dates),
    slice = series.SPY.filter((b) => calendar.has(b.tradeDate));
  const spy = { slice, scan: enrich(slice) };
  const returns = industryReturns(
    read('backtest-local/industries25.csv', 'utf8'),
    slice.map((b) => b.tradeDate),
  );
  const scans = new Map(),
    history = {};
  for (const [symbol, windows] of Object.entries(roster)) {
    const src = load(symbol, calendar, coverage);
    const spans = intervals(windows, symbol, checkDate);
    for (const date of dates)
      if (spans.some((w) => w.from <= date && date <= w.to)) src.active.add(date);
    const n = [...src.active].filter((d) => src.idx.has(d)).length;
    if (!n) coverage.missing.push(symbol);
    else if (n !== src.active.size) coverage.partial[symbol] = src.active.size - n;
    if (spans.at(-1).to < dates.at(-1)) {
      coverage.departed++;
      if (n) coverage.departedQuoted++;
    }
    scans.set(symbol, src);
    history[symbol] = [];
  }
  const days = [],
    mature = [];
  for (const [t, date] of dates.entries()) {
    const ready = [],
      si = slice.findIndex((b) => b.tradeDate === date),
      s = slice[si];
    if (si < 51 || calendar.get(date) - calendar.get(slice[si - 51].tradeDate) !== 51)
      throw Error('SPY history ' + date);
    const stats = (coverage.years[date.slice(0, 4)] ??= { eligible: 0, quoted: 0, warm: 0 });
    let above = 0,
      highs = 0,
      lows = 0;
    for (const src of scans.values()) {
      const i = src.idx.get(date),
        b = src.slice[i],
        active = src.active.has(date);
      if (active) stats.eligible++;
      if (!b) continue;
      history[src.symbol][t] = {
        o: b.open,
        h: b.high,
        l: b.low,
        c: b.close,
        e9: b.e9,
        e10: b.e10,
        e20: b.e20,
        atr: b.atr,
        r: b.ret,
        active,
        run: b.run,
      };
      if (!active) continue;
      stats.quoted++;
      if (b.run < 52) continue;
      stats.warm++;
      ready.push(src);
      above += +(b.close > b.e50);
      let hi = 0,
        lo = Infinity;
      for (let j = i - 50; j < i; j++) {
        hi = Math.max(hi, src.slice[j].high);
        lo = Math.min(lo, src.slice[j].low);
      }
      highs += +(b.close > hi);
      lows += +(b.close < lo);
    }
    // Keep P/L scoring, using the observed close for dollar turnover rather than a dividend-adjusted future scale.
    const ranks = rank30(strength(scans, ready, date, spy, si, 51), scans, date, true);
    const cross = Object.fromEntries(
      Array.from(ranks, ([s, r]) => [s, [r.rsRank, r.rs, r.efficiency, r.distance, r.dollars]]),
    );
    const sector20 = industries.map(
      (_, j) =>
        slice.slice(si - 19, si + 1).reduce((r, b) => r * (1 + returns.get(b.tradeDate)[j]), 1) - 1,
    );
    const signals = [];
    for (const src of ready) {
      const q = signal(src, src.idx.get(date), spy, si, returns, sector20, ranks.get(src.symbol));
      if (q) {
        if (![q.score, ...factors.map((k) => q[k])].every(Number.isFinite)) throw Error('NaN signal');
        signals.push(q);
      }
    }
    // Market feedback can see only five-session outcomes already completed by the close of T.
    const resolved = [];
    for (const q of days[t - 5]?.signals ?? [])
      if (q.kinds.includes('volumeBreak')) {
        const bars = history[q.symbol];
        if (bars[t]?.run >= 6 && bars[t - 4]) resolved.push(+(bars[t].c > bars[t - 4].o));
      }
    mature.push(resolved);
    if (mature.length > 20) mature.shift();
    const success = mean(mature.flat()) ?? 0.5,
      breadth = above / ready.length;
    const vol = Math.sqrt(252 * mean(slice.slice(si - 19, si + 1).map((x) => x.ret * x.ret)));
    const state = marketState(s.close, s.e50, slice[si - 10].e50);
    const recovery = s.close > s.e20 && breadth > 0.5 && highs > lows && success >= 0.5 && vol < 0.35;
    const adaptive = recovery
      ? 'bull'
      : s.close < s.e50 && (s.close < s.e200 || breadth < 0.4)
        ? 'bear'
        : 'range';
    const simple = {};
    for (const n of [20, 50, 200])
      simple['m' + n] = si < n - 1 ? 'range' : s.close > s['e' + n] ? 'bull' : 'bear';
    days.push({
      date,
      cross,
      year: +date.slice(0, 4),
      ...etfs.get(date),
      state,
      adaptive,
      ...simple,
      signals,
      vol,
      breadth,
      highs,
      lows,
      success,
      recovery,
    });
  }
  return { days, history, coverage };
}
