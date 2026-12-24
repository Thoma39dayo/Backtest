import { createHash } from 'node:crypto';
import { MARTIN_LUK_DEFAULT, SYNTHETIC_LABEL } from '../shared/api.interface.ts';
import {
  createSignalScanner,
  DEFAULT_ENGINE_COSTS,
  entryTerms,
  processDailyOrders,
} from '../server/modules/backtest/backtest-engine.ts';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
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
    market = false,
    relative = false,
    partial = false,
    universe = {},
    synthetic = false,
  } = options;
  const params = { ...defaults, ...options.strategy };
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
  if (sessions.length < 2) throw Error('At least two sessions required');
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
    const start = member?.from ? checkDate(member.from) : first;
    const end = member?.to ? checkDate(member.to) : last;
    if (end < start) throw Error('Invalid membership dates: ' + symbol);
    const active = sessions.filter((d) => d >= start && d <= end);
    if (!active.length) continue;
    const bars = input.filter((b) => b.tradeDate <= active.at(-1));
    const prior = bars.findIndex((b) => b.tradeDate >= active[0]);
    if (!benchmark && prior < 0) throw Error(symbol + ' has no data for the requested period');
    const slice = bars.slice(Math.max(0, prior - warmup));
    const idx = new Map(slice.map((b, i) => [b.tradeDate, i]));
    sources[symbol] = {
      sha256: checksum(slice),
      first: slice[0]?.tradeDate,
      last: slice.at(-1)?.tradeDate,
    };
    if (benchmark) bench[symbol] = new Map(slice.map((b) => [b.tradeDate, b.close]));
    if (benchmark && !(symbol === 'SPY' && (market || relative))) continue;
    const missing = active.find((d) => !idx.has(d) && (!partial || d >= slice[0]?.tradeDate));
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
      start: active[0],
      end: active.at(-1),
    });
  }
  if (!diagnostics.length) throw Error('No active members');
  if ((market || relative) && !scans.has('SPY')) throw Error('SPY required for --market and --relative');
  const benchmarks = {};
  for (const s of ['SPY', 'QQQ']) {
    benchmarks[s] = endpointReturn(bench[s] ?? new Map(), first, last);
    if (!synthetic && benchmarks[s] === null) warnings.push(s + ' 缺少基準端點，回報為 N/A。');
  }
  const positions = new Map(),
    trades = [],
    signals = [],
    curve = [];
  const slip = (costs.slippagePct + costs.spreadPct / 2) / 100;
  const fee = (n) => costs.commissionPerOrder + (n * costs.commissionPct) / 100;
  const limit = params.maxExposure / 100;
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
  function sell(p, quote, reason, trim = false) {
    const qty = trim ? (p.originalQty * params.trimPct) / 100 : p.remainingQty;
    const price = quote * (1 - side(p.direction) * slip);
    const commission = fee(qty * price);
    const change = side(p.direction) * (price - p.entryPrice) * qty - commission;
    balance += change;
    p.net += change;
    p.fees += commission;
    p.slippage += Math.abs(price - quote) * qty;
    p.remainingQty -= qty;
    p.fills.push({ date: p.bar.tradeDate, reason, price, qty, commission });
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

  for (const date of sessions) {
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
      if (positions.size >= slots) {
        reject('slots');
        continue;
      }
      // Keep gross market value AND entry notional within the account cap after costs.
      const room = limit * (equity - costs.commissionPerOrder) - gross;
      const unit =
        Math.max(bar.open, price) +
        limit * (Math.abs(price - bar.open) + (price * costs.commissionPct) / 100);
      const qty = Math.min((equity * params.riskPerTrade) / 100 / terms.riskPerUnit, room / unit);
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
      order.status = 'filled';
      order.fillDate = date;
      src.diag.opened++;
    }
    pending = [];
    for (const p of positions.values()) {
      const src = scans.get(p.symbol);
      processDailyOrders(
        p,
        p.bar,
        params,
        (price) => sell(p, price, 'trim', true),
        (price) => sell(p, price, 'stop_loss'),
      );
      if (!positions.has(p.symbol)) continue;
      if (date === src.end) sell(p, p.bar.close, date === last ? 'end_of_data' : 'membership_end');
      else p.exit = side(p.direction) * (p.bar.close - src.scan.emaFast[src.idx.get(date)]) < 0;
    }
    const spy = scans.get('SPY'),
      si = spy?.idx.get(date);
    const spyReturn = relative ? (spy.slice[si].close / spy.slice[si - 20].close - 1) * 100 : 0;
    const regime = market ? Math.sign(spy.slice[si].close - spy.scan.emaSlow[si]) : 0;
    for (const d of diagnostics) {
      const src = scans.get(d.symbol),
        i = src.idx.get(date);
      if (date < src.start || date > src.end || i === undefined || i < warmup) continue;
      const x = src.scan.inspect(i);
      if (!x) continue;
      d.ready++;
      for (const k of ['adr', 'momentum', 'trend']) if (x.stages[k]) d[k]++;
      if (!x.signal) continue;
      d.signal++;
      const order = {
        date,
        symbol: d.symbol,
        ...x.signal,
        adr: x.adr,
        gain1m: x.gain1m,
        score: side(x.signal.direction) * (x.gain1m - spyReturn),
        status: 'pending',
      };
      signals.push(order);
      if (positions.has(d.symbol)) {
        order.status = 'held';
        d.held++;
      } else if (market && regime !== side(order.direction)) {
        order.status = 'market';
        d.filtered++;
      } else if (date === src.end) order.status = 'no_next_session';
      else pending.push(order);
    }
    pending.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol, 'en'));
    pending.forEach((order, i) => (order.rank = i + 1));
    const { equity, gross } = mark('close');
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
    });
  }
  const difference = balance - capital - trades.reduce((s, t) => s + t.pnl, 0);
  if (positions.size || Math.abs(difference) > 0.005) throw Error('Portfolio reconciliation failed');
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
    engineVersion: '2.2',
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
      finalEquity: round(balance),
      returnPct: round(100 * (balance / capital - 1)),
      maxDrawdownPct: round(maxDD),
      avgGrossPct: round(exposureSum / curve.length),
      sharpe: sd > 1e-12 ? round((mean / sd) * Math.sqrt(252)) : null,
      costs: round(trades.reduce((s, t) => s + t.fees + t.slippage + t.borrow, 0)),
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
