// Paired circular moving-block bootstrap. Reuse the same draw indices
// across strategies. Replaying daily returns retains simultaneous positions.
export function simulate(curve, capital, { paths = 5000, block = 20, seed = 2501 } = {}) {
  if (
    !Number.isInteger(paths) ||
    paths < 1 ||
    paths > 50000 ||
    !Number.isInteger(block) ||
    block < 1 ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 4294967295 ||
    curve.length < block ||
    !(capital > 0 && Number.isFinite(capital))
  )
    throw Error('Invalid bootstrap configuration');
  const gross = curve.map(({ equity }, i) => equity / (i ? curve[i - 1].equity : capital));
  if (gross.some((v) => !(v > 0 && Number.isFinite(v)))) throw Error('Invalid bootstrap equity');
  let state = seed;
  function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  }
  const returns = [],
    drawdowns = [],
    streaks = [];
  for (let p = 0; p < paths; p++) {
    let eq = 1,
      peak = 1,
      dd = 0,
      streak = 0,
      maxStreak = 0;
    for (let k = 0; k < gross.length; k += block) {
      const start = Math.floor(random() * gross.length);
      for (let j = 0; j < block && k + j < gross.length; j++) {
        const factor = gross[(start + j) % gross.length];
        eq *= factor;
        peak = Math.max(peak, eq);
        dd = Math.max(dd, 1 - eq / peak);
        streak = factor < 1 ? streak + 1 : 0;
        maxStreak = Math.max(maxStreak, streak);
      }
    }
    if (!Number.isFinite(eq)) throw Error('Non-finite simulation equity');
    returns.push((eq - 1) * 100);
    drawdowns.push(dd * 100);
    streaks.push(maxStreak);
  }
  const quantiles = (a) => {
    a.sort((x, y) => x - y);
    return [5, 50, 95].map((p) => Number(a[Math.ceil((p * paths) / 100) - 1].toFixed(2)));
  };
  const frequency = (a, pred) => Number(((100 * a.filter(pred).length) / paths).toFixed(2));
  return {
    paths,
    seed,
    block,
    sessions: gross.length,
    returnPct: quantiles(returns),
    maxDDPct: quantiles(drawdowns),
    losingDays: quantiles(streaks),
    lossPct: frequency(returns, (x) => x < 0),
    dd20Pct: frequency(drawdowns, (x) => x >= 20 - 1e-10),
  };
}
