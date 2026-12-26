import { etf30, quotes30, target30 } from './core30.mjs';
import { rank30, reject30, screens30 } from './rank30.mjs';
import { participation, setup, variants } from './strategies27.mjs';
import { features, decide, marketState } from './features.mjs';
import { replay } from './execution.mjs';
import { intervals, strength } from './selection.mjs';
import { createHash } from 'node:crypto';
import { MARTIN_LUK_DEFAULT, SYNTHETIC_LABEL } from '../shared/api.interface.ts';
import {
  createSignalScanner,
  DEFAULT_ENGINE_COSTS,
  entryTerms,
} from '../server/modules/backtest/backtest-engine.ts';
import { getUsTradingDays, isUsTradingDay } from '../server/modules/data-import/trading-calendar.ts';
import { endpointReturn } from '../server/modules/backtest/benchmark.ts';

const { params: extra, ...base } = MARTIN_LUK_DEFAULT;
export const defaults = {
  ...base,
  anchorLookback: extra.anchorLookback,
  emaConvergePct: extra.emaConvergePct,
};
export const round = (v, n = 2) => Number(v.toFixed(n)) + 0;
const side = (d) => (d === 'LONG' ? 1 : -1);
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
export const checksum = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

export function checkDate(d) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(d) ||
    !Number.isFinite(Date.parse(d)) ||
    new Date(d).toISOString().slice(0, 10) !== d
  )
    throw Error('Invalid date: ' + d);
  return d;
}

function stats(trades) {
  const sum = (xs) => xs.reduce((s, t) => s + t.pnl, 0);
  const gains = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossWin = sum(gains),
    grossLoss = -sum(losses);
  return {
    count: trades.length,
    wins: gains.length,
    losses: losses.length,
    net: round(sum(trades)),
    winRate: trades.length ? round((100 * gains.length) / trades.length) : null,
    expectancy: trades.length ? round(sum(trades) / trades.length) : null,
    profitFactor: grossLoss ? round(grossWin / grossLoss) : grossWin ? 'Infinity' : null,
  };
}

export function runPortfolio(series, options) {
  const {
    from,
    to,
    capital = 100000,
    slots = 5,
    lab,
    market = false,
    relative = false,
    rs = false,
    strict = false,
    minutes = new Map(),
    partial = false,
    universe = {},
    synthetic = false,
    paper = false,
    variant,
  } = options;
  if (
    variant !== undefined &&
    (!Object.hasOwn(variants, variant) || !lab?.rules?.regime || rs || relative || market)
  )
    throw Error('Invalid V2.7 strategy');
  const audit = options.audit31;
  if (audit && (!options.validation28 || paper || researchInvalid()))
    throw Error('Offline P attribution only');
  function researchInvalid() {
    return (
      options.research30?.screen !== 'P' ||
      !['noRegime', 'fullRange', 'noRS', 'slowExit'].includes(audit)
    );
  }
  const useRank = rs || !!(variant && variant !== 'control');
  if (
    options.excludeEntry &&
    (!options.validation28 || paper || typeof options.excludeEntry !== 'function')
  )
    throw Error('Entry exclusions are for offline validation only');
  const params = { ...defaults, ...options.strategy };
  if (paper && (!lab || Object.keys(universe).length || rs || market || relative))
    throw Error('Paper mode requires fixed long-only lab settings');
  if (
    lab &&
    (params.allowShort ||
      (!lab.returns && ((!paper && !variant) || lab.rules.sector)) ||
      params.emaSlow !== 50)
  )
    throw Error('Lab requires long-only, EMA50 and industry returns');
  if (rs && (params.allowShort || relative))
    throw Error('Use --rs with a long-only strategy and without --relative');
  const policy = options.capital29;
  if (
    policy &&
    (!options.validation28 ||
      variant !== 'dual' ||
      !lab?.rules.regime ||
      paper ||
      options.excludeEntry ||
      params.allowShort ||
      params.maxExposure !== 35 ||
      params.riskPerTrade !== 0.5 ||
      typeof policy.expand !== 'boolean' ||
      typeof policy.bullOnly !== 'boolean' ||
      !Number.isFinite(policy.rate) ||
      policy.rate < 0 ||
      policy.rate > 10)
  )
    throw Error('Invalid offline capital policy');
  const research = options.research30;
  if (
    research &&
    (paper ||
      variant !== 'dual' ||
      !options.validation28 ||
      !lab?.rules.regime ||
      policy ||
      options.excludeEntry ||
      !Object.hasOwn(screens30, research.screen))
  )
    throw Error('Invalid V3 research settings');
  const events = [],
    usedMinutes = new Set();
  const costs = { ...DEFAULT_ENGINE_COSTS, ...options.costs };
  if (
    !Number.isFinite(capital) ||
    capital < 1000 ||
    !Number.isInteger(slots) ||
    slots < 1 ||
    !Number.isInteger(params.emaFast) ||
    !Number.isInteger(params.emaMid) ||
    !Number.isInteger(params.emaSlow) ||
    !(
      0 < params.emaFast &&
      params.emaFast < params.emaMid &&
      params.emaMid < params.emaSlow &&
      params.emaSlow <= 500
    ) ||
    !(
      params.riskPerTrade > 0 &&
      params.riskPerTrade <= 100 &&
      params.maxExposure > 0 &&
      params.maxExposure <= 100
    ) ||
    !(params.stopPctMin > 0 && params.stopPctMin <= params.stopPctMax && params.stopPctMax < 100) ||
    !(
      params.trimAtR > 0 &&
      params.trimPct >= 0 &&
      params.trimPct <= 100 &&
      params.adrMin >= 0 &&
      params.gainMin1m >= 0
    ) ||
    !Number.isInteger(params.anchorLookback) ||
    params.anchorLookback < 1 ||
    params.anchorLookback > 500 ||
    !(params.emaConvergePct >= 0) ||
    typeof params.allowShort !== 'boolean' ||
    Object.entries(params).some(
      ([k, v]) => !(k in defaults) || (k !== 'allowShort' && !Number.isFinite(v)),
    ) ||
    Object.entries(costs).some(
      ([k, v]) => !(k in DEFAULT_ENGINE_COSTS) || !Number.isFinite(v) || v < 0 || v > 100,
    ) ||
    costs.slippagePct + costs.spreadPct / 2 >= 100
  )
    throw Error('Invalid strategy, costs, capital or slots');
  if (days(checkDate(from), checkDate(to)) > 20000) throw Error('Choose a shorter time range');
  const sessions = getUsTradingDays(from, to, 20001);
  if (paper && !sessions.length) throw Error('No trading sessions');
  if (!paper && sessions.length < 2) throw Error('At least two sessions required');
  const first = sessions[0],
    last = sessions.at(-1);
  const symbols = Object.keys(series)
    .filter((s) => !['SPY', 'QQQ'].includes(s))
    .sort();
  if (!symbols.length) throw Error('SPY and QQQ are benchmarks. Include a tradable symbol.');
  if (!synthetic && symbols.some((s) => /^DEMO(?:-|$)/.test(s)))
    throw Error('Synthetic symbols are reserved for demo');
  const warmup = Math.max(51, params.emaSlow + 1, params.anchorLookback);
  const warnings = synthetic ? [SYNTHETIC_LABEL] : [];
  if (!synthetic && !Object.keys(universe).length)
    warnings.push('固定股票池可能有倖存者偏差，未校正歷史成分股。');
  if (Object.keys(universe).length) {
    const undated = [];
    for (const [sym, member] of Object.entries(universe)) {
      if (!symbols.includes(sym)) throw Error('Missing ticker ' + sym);
      const ranges = intervals(member, sym, checkDate);
      if (ranges.some((m) => !m.knownFrom || !m.knownTo)) undated.push(sym);
    }
    if (undated.length)
      warnings.push(undated.length + ' 個代號缺公告日，按有效期尾收市離場，可能有前視偏差。');
  }
  const diagnostics = [],
    sources = {},
    bench = {},
    scans = new Map(),
    calendars = new Map();
  for (const symbol of Object.keys(series).sort()) {
    const input = series[symbol];
    const benchmark = ['SPY', 'QQQ'].includes(symbol);
    const member = benchmark ? undefined : universe[symbol];
    if (!benchmark && Object.keys(universe).length && !member)
      throw Error('Missing membership: ' + symbol);
    const ranges = member ? intervals(member, symbol, checkDate) : [{ from: first, to: last }];
    const active = [],
      ends = new Map();
    for (const m of ranges) {
      const dates = sessions.filter((d) => d >= m.from && d <= m.to);
      if (!dates.length) continue;
      if (m.knownTo && m.to <= to && m.knownTo > dates.at(-1))
        throw Error('Removal was not known on the last trading day: ' + symbol);
      active.push(...dates);
      if (m.settlement !== undefined && m.to <= to && dates.at(-1) !== m.to)
        throw Error('Settlement must be on a trading day: ' + symbol);
      if (!paper) ends.set(dates.at(-1), dates.at(-1) === m.to ? m.settlement : undefined);
    }
    if (!active.length) continue;
    const bars = input.filter((b) => b.tradeDate <= active.at(-1));
    const prior = bars.findIndex((b) => b.tradeDate >= active[0]);
    if (!benchmark && partial && !member && input[0]?.tradeDate > last) {
      warnings.push(symbol + ' 期內尚未有報價，已跳過。');
      continue;
    }
    if (!benchmark && prior < 0) throw Error(symbol + ' has no data for the requested period');
    const slice = bars.slice(Math.max(0, prior - warmup));
    const idx = new Map(slice.map((b, i) => [b.tradeDate, i]));
    sources[symbol] = {
      sha256: checksum(slice),
      first: slice[0]?.tradeDate,
      last: slice.at(-1)?.tradeDate,
    };
    if (benchmark) bench[symbol] = new Map(slice.map((b) => [b.tradeDate, b.close]));
    if (benchmark && !(symbol === 'SPY' && (market || relative || rs || lab))) continue;
    const missing = active.find((d) => !idx.has(d) && (!partial || member || d >= slice[0]?.tradeDate));
    if (missing) throw Error(symbol + ' missing session ' + missing + '; repair the input data');
    if (!slice.length) throw Error(symbol + ' has no prices');
    const pre = Math.max(0, Math.min(prior, warmup));
    if (pre < warmup) {
      if (!partial || benchmark)
        throw Error(
          symbol +
            ' warm-up ' +
            pre +
            '/' +
            warmup +
            '; supply earlier prices or explicitly use --partial',
        );
      warnings.push(symbol + ' 預熱不足，首 ' + (warmup - pre) + ' 根可用日線只作預熱。');
    }
    const key = slice[0].tradeDate + ':' + active.at(-1);
    if (!calendars.has(key))
      calendars.set(key, getUsTradingDays(slice[0].tradeDate, active.at(-1), 21000));
    const calendar = calendars.get(key);
    if (calendar.length !== slice.length || calendar.some((d, i) => slice[i].tradeDate !== d))
      throw Error(symbol + ' has gaps or unexpected dates including warm-up');
    const diag = {
      symbol,
      warmup: pre,
      ready: 0,
      adr: 0,
      momentum: 0,
      trend: 0,
      signal: 0,
      held: 0,
      filtered: 0,
      blocked: 0,
      opened: 0,
    };
    if (!benchmark) diagnostics.push(diag);
    scans.set(symbol, {
      slice,
      idx,
      diag,
      scan: createSignalScanner(slice, params),
      auditExit:
        audit === 'slowExit' ? createSignalScanner(slice, { ...params, emaFast: 20 }).emaFast : null,
      active: new Set(active),
      ends,
    });
  }
  if (!diagnostics.length) throw Error('No active members');
  if ((market || relative || rs || lab) && !scans.has('SPY'))
    throw Error('SPY required for --market, --relative or --rs');
  const benchmarks = {};
  for (const s of ['SPY', 'QQQ']) {
    benchmarks[s] =
      paper && first === last && bench[s]?.has(first)
        ? 0
        : endpointReturn(bench[s] ?? new Map(), first, last);
    if (!synthetic && (!paper || bench[s]) && benchmarks[s] === null)
      warnings.push(s + ' 缺少基準端點，回報為 N/A。');
  }
  const positions = new Map(),
    trades = [],
    signals = [],
    curve = [];
  const slip = (costs.slippagePct + costs.spreadPct / 2) / 100;
  const fee = (n) => costs.commissionPerOrder + (n * costs.commissionPct) / 100;
  const core = research?.core ? etf30(slip) : null;
  if (core && (costs.commissionPct || costs.commissionPerOrder))
    throw Error('ETF research requires zero commission');
  const quotes = core ? quotes30(series, sessions) : null;
  let stateAtSignal = 'range';
  const baseLimit = params.maxExposure / 100;
  let credit = 0,
    previous = policy?.previous ?? null;
  if (
    previous !== null &&
    (checkDate(previous) >= first ||
      getUsTradingDays(previous, first).length !== 2 ||
      !isUsTradingDay(previous))
  )
    throw Error('Invalid capital carry date');
  let balance = capital,
    peak = capital,
    pending = [],
    maxDD = 0,
    exposureSum = 0;
  function mark(key) {
    let equity = balance,
      gross = 0;
    for (const p of positions.values()) {
      const price = p.bar[key];
      equity += side(p.direction) * p.remainingQty * (price - p.entryPrice);
      gross += price * p.remainingQty;
    }
    return { equity, gross };
  }
  function sell(p, quote, reason, trim = false, time) {
    const qty = trim && params.trimPct < 100 ? (p.originalQty * params.trimPct) / 100 : p.remainingQty;
    const price = reason === 'settlement' ? quote : quote * (1 - side(p.direction) * slip);
    const commission = reason === 'settlement' ? 0 : fee(qty * price);
    const change = side(p.direction) * (price - p.entryPrice) * qty - commission;
    balance += change;
    p.net += change;
    p.fees += commission;
    p.slippage += Math.abs(price - quote) * qty;
    p.remainingQty -= qty;
    p.fills.push({ date: p.bar.tradeDate, ...(time ? { time } : {}), reason, price, qty, commission });
    if (trim) {
      p.trimmed = true;
      p.stopPrice = p.entryPrice;
      if (p.remainingQty > 0) return;
    }
    positions.delete(p.symbol);
    trades.push({
      symbol: p.symbol,
      direction: p.direction,
      signalDate: p.signalDate,
      entryDate: p.entryDate,
      exitDate: p.bar.tradeDate,
      entryPrice: p.entryPrice,
      quantity: p.originalQty,
      initialStop: p.initialStop,
      reason,
      pnl: p.net,
      r: p.net / (p.originalQty * p.initialRiskPerUnit),
      fees: p.fees,
      borrow: p.borrow,
      slippage: p.slippage,
      fills: p.fills,
    });
  }

  let latestRanks, snapshot;
  for (const date of sessions) {
    // ACT/365 on prior close cash only. No proceeds from today's fills earn retrospective interest.
    let interest = 0;
    if (policy) {
      if (previous && policy.rate) {
        const close = mark('close');
        interest =
          (((Math.max(0, close.equity - close.gross) * policy.rate) / 100) * days(previous, date)) / 365;
        balance += interest;
        credit += interest;
      }
      previous = date;
    }
    // Prior close orders precede entries. Intraday proceeds cannot finance opening fills.
    for (const p of positions.values()) {
      const src = scans.get(p.symbol),
        prev = p.bar;
      p.bar = src.slice[src.idx.get(date)];
      if (p.direction === 'SHORT') {
        const charge =
          (((prev.close * p.remainingQty * costs.borrowRateAnnualPct) / 100) *
            days(prev.tradeDate, date)) /
          365;
        balance -= charge;
        p.net -= charge;
        p.borrow += charge;
      }
      if (p.exit) sell(p, p.bar.open, 'trailing_stop');
      else if (side(p.direction) * (p.bar.open - p.stopPrice) <= 0) sell(p, p.bar.open, 'gap_stop');
    }
    if (core)
      balance += core.open(
        quotes.get(date).open,
        mark('open'),
        target30(research.core, stateAtSignal),
        date,
      );
    for (const order of pending) {
      const { symbol, direction, stopPrice } = order;
      const src = scans.get(symbol),
        bar = src.slice[src.idx.get(date)];
      const price = bar.open * (1 + side(direction) * slip);
      const terms = entryTerms(direction, stopPrice, bar.open, price, params);
      const { equity, gross } = mark('open');
      const reject = (why) => {
        order.status = why;
        src.diag.blocked++;
      };
      if (!terms) {
        reject('invalid_gap');
        continue;
      }
      // Stress only. Leave the ticker in the RS ranking and breadth denominator.
      if (options.excludeEntry?.(symbol, order.date)) {
        reject('stress_skip');
        continue;
      }
      if (positions.size >= slots) {
        reject('slots');
        continue;
      }
      // Keep gross market value AND entry notional within the account cap after costs.
      // The previous close determines the entry ceiling. Never use today's SPY close here.
      const limit =
        research?.core === 'adaptive' && order.state === 'range'
          ? 0.2
          : policy?.expand && order.state === 'bull'
            ? 0.6
            : baseLimit;
      const room = limit * (equity - costs.commissionPerOrder) - gross;
      const unit =
        Math.max(bar.open, price) +
        limit * (Math.abs(price - bar.open) + (price * costs.commissionPct) / 100);
      const risk = params.riskPerTrade * (order.riskScale ?? 1);
      const available = core ? (equity - gross - core.gross) / price : Infinity;
      const qty = Math.min((equity * risk) / 100 / terms.riskPerUnit, room / unit, available);
      if (!(qty * price > 1e-6)) {
        reject('exposure');
        continue;
      }
      const commission = fee(qty * price);
      balance -= commission;
      positions.set(symbol, {
        symbol,
        direction,
        signalDate: order.date,
        entryDate: date,
        entryPrice: price,
        originalQty: qty,
        remainingQty: qty,
        stopPrice: terms.stop,
        initialStop: terms.stop,
        initialRiskPerUnit: terms.riskPerUnit,
        trimmed: false,
        bar,
        net: -commission,
        fees: commission,
        slippage: Math.abs(price - bar.open) * qty,
        borrow: 0,
        fills: [],
      });
      if (policy) order.capPct = round(limit * 100);
      order.status = 'filled';
      order.fillDate = date;
      src.diag.opened++;
    }
    pending = [];
    for (const p of positions.values()) {
      const src = scans.get(p.symbol);
      const key = p.symbol + '/' + date;
      const tape = minutes.get(key);
      if (tape) usedMinutes.add(key);
      replay(p, params, tape, strict, events, sell);
      if (!positions.has(p.symbol)) continue;
      if (src.ends.has(date)) {
        const settlement = src.ends.get(date);
        if (settlement !== undefined) sell(p, settlement, 'settlement');
        else sell(p, p.bar.close, date === last ? 'end_of_data' : 'membership_end');
      } else
        p.exit =
          side(p.direction) * (p.bar.close - (src.auditExit ?? src.scan.emaFast)[src.idx.get(date)]) < 0;
    }
    const spy = scans.get('SPY'),
      si = spy?.idx.get(date);
    // Scratch cache belongs to one replay window, never to the user or the account.
    // Cross-sectional scores do not depend on holdings, cash or slippage.
    const cache = research?.rankCache;
    const cached = cache?.get(date);
    const ranks =
      cached?.ranks ??
      (useRank || (paper && date === last) ? strength(scans, diagnostics, date, spy, si, warmup) : null);
    const selections =
      research && research.screen !== 'B' ? (cached?.selections ?? rank30(ranks, scans, date)) : null;
    if (cache && (!cached || (!cached.selections && selections))) cache.set(date, { ranks, selections });
    if (options.snapshot30 && date === last) {
      const scored = selections ?? rank30(ranks, scans, date);
      snapshot = {
        date,
        state: marketState(spy.slice[si].close, spy.scan.emaSlow[si], spy.scan.emaSlow[si - 10]),
        rows: [...scored.values()].map((x) => {
          const src = scans.get(x.symbol),
            i = src.idx.get(date);
          const info = src.scan.inspect(i);
          const candidate = info ? setup(src, i, info, params, variant) : {};
          return {
            ...x,
            close: src.slice[i].close,
            setup: candidate.signal ? candidate.kind : null,
            reason: reject30(x, 'L'),
            baseline: reject30(x, 'B') === null,
          };
        }),
      };
    }
    if (paper && date === last) latestRanks = ranks;
    const breadth = paper || variant ? participation(scans, diagnostics, date, warmup) : null;
    const spyReturn = relative ? (spy.slice[si].close / spy.slice[si - 20].close - 1) * 100 : 0;
    const regime = market ? Math.sign(spy.slice[si].close - spy.scan.emaSlow[si]) : 0;
    for (const d of diagnostics) {
      const src = scans.get(d.symbol),
        i = src.idx.get(date);
      if (!src.active.has(date) || i === undefined || i < warmup) continue;
      const x = src.scan.inspect(i);
      if (!x) continue;
      d.ready++;
      for (const k of ['adr', 'momentum', 'trend']) if (x.stages[k]) d[k]++;
      const candidate = setup(src, i, x, params, variant);
      if (!candidate.signal) continue;
      d.signal++;
      const rank = useRank ? ranks?.get(d.symbol) : null;
      const selected = selections?.get(d.symbol);
      const reason = selected ? reject30(selected, research.screen) : null;
      const fixed = lab?.labels
        ? (lab.labels[d.symbol]?.find((m) => m.from <= date && date <= m.to)?.sector ?? null)
        : undefined;
      const factors = lab ? features(src, i, spy, si, lab.returns, fixed) : null;
      const decision = lab ? decide(factors, lab.rules) : null;
      if (audit === 'noRegime' && decision.reject === 'bear') {
        decision.reject = null;
        decision.riskScale = 0.5;
      }
      if (audit === 'fullRange' && factors.state === 'range') decision.riskScale = 1;
      const order = {
        ...(lab ? { ...factors, riskScale: decision.riskScale } : {}),
        date,
        symbol: d.symbol,
        ...candidate.signal,
        ...(variant
          ? { setup: candidate.kind, priorHigh: candidate.high, breadthPct: breadth.pct }
          : {}),
        adr: x.adr,
        gain1m: x.gain1m,
        ...(rank
          ? { rsRank: rank.rank, rsSize: rank.size, excess20: rank.excess20, excess50: rank.excess50 }
          : {}),
        ...(selected ? { selection: selected } : {}),
        score:
          selected?.score ?? rank?.score ?? side(candidate.signal.direction) * (x.gain1m - spyReturn),
        status: 'pending',
      };
      signals.push(order);
      if (positions.has(d.symbol)) {
        order.status = 'held';
        d.held++;
      } else if (decision?.reject) {
        order.status = decision.reject;
        d.filtered++;
      } else if (policy?.bullOnly && factors.state !== 'bull') {
        order.status = 'not_bull';
        d.filtered++;
      } else if (market && regime !== side(order.direction)) {
        order.status = 'market';
        d.filtered++;
      } else if (variant === 'breadth' && !(breadth.pct >= 50)) {
        order.status = 'breadth';
        d.filtered++;
      } else if (audit !== 'noRS' && rank && (rank.score <= 0 || rank.rank > Math.ceil(rank.size / 2))) {
        order.status = 'rs';
        d.filtered++;
      } else if (reason && !(audit === 'noRS' && reason === 'rs')) {
        order.status = reason;
        d.filtered++;
      } else if (src.ends.has(date)) order.status = 'no_next_session';
      else pending.push(order);
    }
    pending.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol, 'en'));
    pending.forEach((order, i) => (order.rank = i + 1));
    if (core) {
      balance += core.close(quotes.get(date).close, date === last, date);
      stateAtSignal = marketState(spy.slice[si].close, spy.scan.emaSlow[si], spy.scan.emaSlow[si - 10]);
    }
    const { equity, gross: stockGross } = mark('close');
    const gross = stockGross + (core?.gross ?? 0);
    if (core && equity - gross < -0.00001) throw Error('ETF and stock budget exceeded ' + date);
    if (!(equity > 0 && Number.isFinite(equity))) throw Error('Invalid or exhausted equity on ' + date);
    peak = Math.max(peak, equity);
    const dd = 100 * (1 - equity / peak);
    maxDD = Math.max(maxDD, dd);
    exposureSum += (100 * gross) / equity;
    curve.push({
      date,
      equity: round(equity),
      drawdown: round(dd),
      grossPct: round((100 * gross) / equity),
      positions: positions.size,
      ...(core
        ? {
            corePct: round((100 * core.gross) / equity),
            stockPct: round((100 * stockGross) / equity),
            coreNet: round(core.net),
          }
        : {}),
      ...(policy ? { interest, cash: round(equity - gross) } : {}),
      ...(breadth ? { breadth } : {}),
      ...(options.validation28 && spy
        ? {
            state: marketState(spy.slice[si].close, spy.scan.emaSlow[si], spy.scan.emaSlow[si - 10]),
            spy: spy.slice[si].close,
          }
        : {}),
    });
  }
  const unresolved = events.filter((e) => e.resolution !== 'minute_resolved').length;
  if (unresolved) warnings.push('有 ' + unresolved + ' 次價格觸發先後未明，已按成交假設處理。');
  if (minutes.size && !usedMinutes.size) warnings.push('提供的分鐘線沒有覆蓋持倉日。');
  const open = [...positions.values()];
  const difference =
    balance -
    capital -
    credit -
    (core?.net ?? 0) -
    trades.reduce((s, t) => s + t.pnl, 0) -
    open.reduce((s, p) => s + p.net, 0);
  const { equity, gross } = mark('close');
  function paperAccount() {
    const holdings = open.map((p) => ({
      symbol: p.symbol,
      entryDate: p.entryDate,
      signalDate: p.signalDate,
      entryPrice: p.entryPrice,
      initialStop: p.initialStop,
      quantity: p.originalQty,
      remaining: p.remainingQty,
      stop: p.stopPrice,
      close: p.bar.close,
      realized: p.net,
      unrealized: p.remainingQty * (p.bar.close - p.entryPrice),
      risk: p.remainingQty * Math.max(0, p.bar.close - p.stopPrice),
      exitPending: p.exit,
      fills: p.fills,
    }));
    const spy = scans.get('SPY'),
      i = spy.idx.get(last);
    const todays = new Map(signals.filter((o) => o.date === last).map((o) => [o.symbol, o]));
    const scanner = diagnostics
      .map(({ symbol }) => {
        const s = scans.get(symbol),
          j = s.idx.get(last);
        const x = j >= warmup ? s.scan.inspect(j) : null,
          order = todays.get(symbol);
        const rank = latestRanks?.get(symbol);
        const status =
          order?.status ??
          (positions.has(symbol)
            ? 'held'
            : !x
              ? 'warmup'
              : variant === 'breakout'
                ? setup(s, j, x, params, variant).status
                : !x.stages.adr
                  ? 'adr'
                  : !x.stages.momentum
                    ? 'momentum'
                    : !x.stages.trend
                      ? 'trend'
                      : 'pullback');
        return {
          symbol,
          close: s.slice[j]?.close,
          rsRank: rank?.rank,
          rsScore: rank?.score,
          excess20: rank?.excess20,
          excess50: rank?.excess50,
          setup: order?.setup,
          adr: x?.adr,
          gain1m: x?.gain1m,
          status,
          rank: order?.rank,
          stop: order?.stopPrice,
          scale: order?.riskScale,
        };
      })
      .sort(
        (a, b) =>
          (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
          (useRank ? (a.rsRank ?? Infinity) - (b.rsRank ?? Infinity) : 0) ||
          (b.gain1m ?? -Infinity) - (a.gain1m ?? -Infinity) ||
          a.symbol.localeCompare(b.symbol, 'en'),
      );
    return {
      holdings,
      scanner,
      breadth: curve.at(-1).breadth,
      pending,
      regime: marketState(spy.slice[i].close, spy.scan.emaSlow[i], spy.scan.emaSlow[i - 10]),
      cash: round(equity - gross),
      gross: round(gross),
      risk: round(holdings.reduce((s, p) => s + p.risk, 0)),
      unrealized: round(equity - balance),
      realized: round(balance - capital),
    };
  }
  if ((!paper && positions.size) || !(Math.abs(difference) <= 0.005))
    throw Error('Portfolio reconciliation failed');
  for (const d of diagnostics) if (!d.ready) warnings.push(d.symbol + ' 期內沒有可評估日線。');
  if (!diagnostics.some((d) => d.ready)) throw Error('Insufficient history after warm-up');
  signals.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.symbol.localeCompare(b.symbol, 'en'),
  );
  const returns = curve
    .slice(1)
    .map((p, i) => p.equity / curve[i].equity - 1 - costs.riskFreeRatePct / 25200);
  const mean = returns.reduce((s, x) => s + x, 0) / returns.length;
  const sd = Math.sqrt(returns.reduce((s, x) => s + (x - mean) ** 2, 0) / (returns.length - 1));
  return {
    ...(snapshot ? { snapshot } : {}),
    ...(paper ? { paper: paperAccount() } : {}),
    ...(core ? { core30: { orders: core.orders, net: core.net, cost: core.cost } } : {}),
    ...(policy ? { interest: credit, capital29: policy } : {}),
    engineVersion: research
      ? '3.0'
      : policy
        ? '2.9'
        : options.validation28
          ? '2.8.1'
          : variant || paper
            ? '2.7'
            : lab
              ? '2.5'
              : '2.4',
    ...(variant ? { variant } : {}),
    ...(lab ? { rules: lab.rules } : {}),
    execution: {
      strict,
      rs,
      events,
      providedSessions: minutes.size,
      usedSessions: [...usedMinutes],
      minuteChecksum: minutes.size ? checksum([...minutes]) : null,
    },
    strategyVersion: options.strategyVersion ?? '1.0',
    params,
    costs,
    executionMode: 'next_open',
    capital,
    slots,
    market,
    relative,
    partial,
    universe,
    synthetic,
    first,
    last,
    sources,
    summary: {
      ...stats(trades),
      finalEquity: round(equity),
      returnPct: round(100 * (equity / capital - 1)),
      maxDrawdownPct: round(maxDD),
      avgGrossPct: round(exposureSum / curve.length),
      sharpe: sd > 1e-12 ? round((mean / sd) * Math.sqrt(252)) : null,
      costs: round(
        (core?.cost ?? 0) + [...trades, ...open].reduce((s, t) => s + t.fees + t.slippage + t.borrow, 0),
      ),
    },
    long: stats(trades.filter((t) => t.direction === 'LONG')),
    short: stats(trades.filter((t) => t.direction === 'SHORT')),
    accounting: { difference: round(difference), reconciled: true },
    benchmarks,
    warnings,
    diagnostics,
    curve,
    signals,
    trades,
  };
}
