// Inclusive, pre-announced membership windows. Do not infer removals from the last quote.
export function intervals(member, symbol, checkDate) {
  const ranges = Array.isArray(member) ? member : [member];
  if (!ranges.length) throw Error('Empty membership: ' + symbol);
  let previous = null;
  for (const m of ranges) {
    if (
      !m ||
      typeof m.from !== 'string' ||
      typeof m.to !== 'string' ||
      checkDate(m.from) > checkDate(m.to) ||
      (previous && m.from <= previous) ||
      (m.knownFrom !== undefined && checkDate(m.knownFrom) > m.from) ||
      (m.knownTo !== undefined && checkDate(m.knownTo) > m.to) ||
      (m.settlement !== undefined && (!Number.isFinite(m.settlement) || m.settlement < 0 || !m.knownTo))
    )
      throw Error('Invalid, overlapping or late membership: ' + symbol);
    if (m.settlement !== undefined && m !== ranges.at(-1))
      throw Error('Settlement must end the last membership: ' + symbol);
    previous = m.to;
  }
  return ranges;
}

// Rank all active, warmed names, including those with no entry signal. No future bars.
export function strength(scans, diagnostics, date, spy, si, warmup) {
  const change = (bars, i, n) => 100 * (bars[i].close / bars[i - n].close - 1);
  const base20 = change(spy.slice, si, 20),
    base50 = change(spy.slice, si, 50);
  const pool = [];
  for (const { symbol } of diagnostics) {
    const src = scans.get(symbol),
      i = src.idx.get(date);
    if (!src.active.has(date) || i === undefined || i < warmup) continue;
    const excess20 = change(src.slice, i, 20) - base20,
      excess50 = change(src.slice, i, 50) - base50;
    pool.push({ symbol, excess20, excess50, score: (excess20 + excess50) / 2 });
  }
  pool.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol, 'en'));
  return new Map(pool.map((x, i) => [x.symbol, { ...x, rank: i + 1, size: pool.length }]));
}
