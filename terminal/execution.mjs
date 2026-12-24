import { processDailyOrders } from '../server/modules/backtest/backtest-engine.ts';
import { isUsTradingDay } from '../server/modules/data-import/trading-calendar.ts';

// All times are start-labelled, regular-session New York minutes.
// Require whole sessions: a partial tape must never silently replace the daily extremes.
export function indexMinutes(rows, series) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Expected non-empty 1-minute OHLC rows');
  const sessions = new Map(),
    daily = new Map();
  for (const { symbol, date, time, open, high, low, close } of rows) {
    const key = symbol + '/' + date;
    if (
      !Object.hasOwn(series, symbol) ||
      ['SPY', 'QQQ'].includes(symbol) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !isUsTradingDay(date) ||
      !/^\d\d:[0-5]\d$/.test(time)
    )
      throw Error('Invalid minute key ' + key);
    const nums = [open, high, low, close].map((x) =>
      typeof x === 'number' || typeof x === 'string' ? Number(x) : NaN,
    );
    const [o, h, l, c] = nums;
    if (nums.some((x) => !Number.isFinite(x) || x <= 0) || l > Math.min(o, c) || h < Math.max(o, c))
      throw Error('Invalid minute OHLC ' + key + ' ' + time);
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key).push({ time, open: o, high: h, low: l, close: c });
  }
  for (const [key, list] of sessions) {
    const [symbol, date] = key.split('/');
    if (!daily.has(symbol)) daily.set(symbol, new Map(series[symbol].map((b) => [b.tradeDate, b])));
    const bar = daily.get(symbol).get(date);
    if (!bar) throw Error('No matching daily price ' + key);
    list.sort((a, b) => a.time.localeCompare(b.time));
    const weekday = new Date(date).getUTCDay();
    const half =
      date.endsWith('-07-03') ||
      date.endsWith('-12-24') ||
      (weekday === 5 &&
        date.slice(5, 7) === '11' &&
        Number(date.slice(-2)) >= 23 &&
        Number(date.slice(-2)) <= 29);
    if (
      list.length !== (half ? 210 : 390) ||
      list.some(({ time }, i) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) !== 570 + i)
    )
      throw Error('Incomplete or duplicate regular session ' + key);
    const values = {
      open: list[0].open,
      high: Math.max(...list.map((b) => b.high)),
      low: Math.min(...list.map((b) => b.low)),
      close: list.at(-1).close,
    };
    for (const [k, v] of Object.entries(values)) {
      if (Math.abs(v - bar[k]) > Math.max(1e-6, bar[k] * 1e-5))
        throw Error('Minute/daily ' + k + ' mismatch (check adjustments) ' + key);
    }
  }
  return sessions;
}

// Distinguish an old stop competing with a target from a new stop activated by a trim.
export function ambiguity(p, b, params) {
  if (p.trimmed || !params.trimPct) return null;
  const sign = p.direction === 'LONG' ? 1 : -1;
  const target = p.entryPrice + sign * params.trimAtR * p.initialRiskPerUnit;
  const worst = sign > 0 ? b.low : b.high,
    best = sign > 0 ? b.high : b.low;
  if (sign * (b.open - p.stopPrice) <= 0 || sign * (b.open - target) >= 0 || sign * (best - target) < 0)
    return null;
  if (sign * (worst - p.stopPrice) <= 0) return 'stop_or_target';
  if (params.trimPct < 100 && sign * (worst - p.entryPrice) <= 0 && sign * (b.close - p.entryPrice) > 0)
    return 'trim_or_reversal';
  return null;
}

export function replay(p, params, tape, strict, events, sell) {
  const day = p.bar,
    daily = ambiguity(p, day, params);
  const record = (kind, time, resolution) =>
    events.push({
      symbol: p.symbol,
      date: day.tradeDate,
      entryDate: p.entryDate,
      kind,
      time,
      resolution,
    });
  let uncertain = false;
  for (const b of tape ?? [day]) {
    const kind = tape ? ambiguity(p, b, params) : daily;
    if (kind) {
      uncertain = true;
      record(
        kind,
        b.time ?? '',
        kind === 'stop_or_target' ? 'stop_first' : strict ? 'trim_then_stop' : 'daily_rule',
      );
    }
    const fill = (quote, trim) => sell(p, quote, trim ? 'trim' : 'stop_loss', trim, b.time);
    processDailyOrders(
      p,
      b,
      params,
      (price) => fill(price, true),
      (price) => fill(price, false),
    );
    if (strict && kind === 'trim_or_reversal' && p.remainingQty > 0 && p.trimmed)
      fill(p.stopPrice, false);
    if (p.remainingQty <= 0) break;
  }
  if (tape && daily && !uncertain) record(daily, '', 'minute_resolved');
}
