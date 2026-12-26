// The stock ledger uses P&L accounting. Mark ETF gains once per leg and reserve its notional separately.
export function quotes30(series, dates) {
  const names = series.QQQ ? ['SPY', 'QQQ'] : ['SPY'];
  const maps = names.map((name) => new Map(series[name].map((b) => [b.tradeDate, b])));
  return new Map(
    dates.map((d) => {
      const bars = maps.map((m) => m.get(d));
      if (bars.some((b) => !(b?.open > 0 && b.close > 0 && Number.isFinite(b.open + b.close))))
        throw Error('ETF missing price ' + d);
      return [d, { open: bars.map((b) => b.open), close: bars.map((b) => b.close) }];
    }),
  );
}
export function target30(mode, state) {
  if (mode === 'fixed') return 0.6;
  if (mode === 'adaptive') return { bull: 0.6, range: 0.4, bear: 0.15 }[state];
  throw Error('Unknown ETF mode');
}
export function etf30(slip) {
  let units = [],
    last = 0,
    target = null,
    net = 0,
    cost = 0;
  const orders = [];
  const value = (prices) => prices.reduce((s, p, i) => s + p * (units[i] ?? 0), 0);
  function mark(prices) {
    const v = value(prices),
      change = v - last;
    last = v;
    net += change;
    return change;
  }
  function rebalance(prices, amount, date, side) {
    const next = prices.map((p) => amount / prices.length / p);
    const turnover = prices.reduce((s, p, i) => s + p * Math.abs(next[i] - (units[i] ?? 0)), 0);
    const fee = slip * turnover;
    units = next;
    last = value(prices);
    net -= fee;
    cost += fee;
    orders.push({ date, side, target, amount, turnover, fee });
    return -fee;
  }
  return {
    get gross() {
      return last;
    },
    get net() {
      return net;
    },
    get cost() {
      return cost;
    },
    orders,
    open(prices, stockMark, weight, date) {
      const overnight = mark(prices);
      if (weight === target) return overnight;
      if (!(weight >= 0 && weight <= 1)) throw Error('Invalid ETF target');
      target = weight;
      const equity = stockMark.equity + overnight;
      // Sale and purchase fees must fit even if all old holdings are replaced.
      const safe = (equity - stockMark.gross - last * slip) / (1 + slip);
      const amount = Math.max(0, Math.min(weight * equity, safe));
      return overnight + rebalance(prices, amount, date, 'open');
    },
    close(prices, liquidate, date) {
      return mark(prices) + (liquidate ? rebalance(prices, 0, date, 'close') : 0);
    },
  };
}
