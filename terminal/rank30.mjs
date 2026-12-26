// All scores are computed at the close, before checking the next open.
// P = reorder original candidates. Q and L also change eligibility.
export const screens30 = {
  B: { name: '原版相對強度', fraction: 0.5 },
  P: { name: '只改排序', fraction: 0.5 },
  Q: { name: '綜合前 30%', fraction: 0.3 },
  L: { name: '流動性及綜合前 30%', fraction: 0.3, minDollar: 5000000 },
};
function percentiles(rows, key, output) {
  rows.sort((a, b) => a[key] - b[key]);
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && rows[j][key] === rows[i][key]) j++;
    const value = rows.length === 1 ? 50 : (50 * (i + j - 1)) / (rows.length - 1);
    for (; i < j; i++) rows[i][output] = value;
  }
}
export function rank30(ranks, scans, date, rawTurnover = false) {
  const rows = [];
  for (const [symbol, rs] of ranks) {
    const src = scans.get(symbol),
      i = src.idx.get(date),
      bars = src.slice;
    if (i < 50 || i === undefined || !src.active.has(date)) throw Error('Unaligned selection ' + symbol);
    let path = 0,
      high = 0,
      dollars = 0;
    for (let j = i - 49; j <= i; j++) {
      high = Math.max(high, bars[j].high);
      if (j > i - 20) {
        path += Math.abs(bars[j].close - bars[j - 1].close);
        dollars += (rawTurnover ? bars[j - 1].raw : bars[j - 1].close) * bars[j - 1].volume;
      }
    }
    const distance = 100 * (bars[i].close / high - 1);
    const efficiency = path ? (bars[i].close - bars[i - 20].close) / path : 0;
    rows.push({
      symbol,
      rsRank: rs.rank,
      rs: rs.score,
      excess20: rs.excess20,
      excess50: rs.excess50,
      efficiency,
      distance,
      dollars: dollars / 20,
    });
  }
  for (const [key, out] of [
    ['rs', 'momentum'],
    ['efficiency', 'trend'],
    ['distance', 'nearHigh'],
    ['dollars', 'liquidity'],
  ])
    percentiles(rows, key, out);
  for (const x of rows)
    x.score = 0.45 * x.momentum + 0.25 * x.trend + 0.2 * x.nearHigh + 0.1 * x.liquidity;
  rows.sort((a, b) => b.score - a.score || b.rs - a.rs || a.symbol.localeCompare(b.symbol, 'en'));
  return new Map(rows.map((x, i) => [x.symbol, { ...x, rank: i + 1, size: rows.length }]));
}
export function reject30(x, screen) {
  if (!x || !(x.rs > 0) || x.rsRank > Math.ceil(x.size / 2)) return 'rs';
  const rule = screens30[screen];
  if (rule.minDollar && x.dollars < rule.minDollar) return 'liquidity';
  if (screen !== 'B' && screen !== 'P' && x.rank > Math.ceil(rule.fraction * x.size)) return 'quality';
  return null;
}
