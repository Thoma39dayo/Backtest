export const industries = [
  'NoDur',
  'Durbl',
  'Manuf',
  'Enrgy',
  'Chems',
  'BusEq',
  'Telcm',
  'Utils',
  'Shops',
  'Hlth',
  'Money',
  'Other',
];
export function industryReturns(text, dates) {
  const lines = text.split(/\r?\n/).map((x) => x.trim());
  const i = lines.findIndex((x) => /Average Value Weighted Returns\s*--\s*Daily/i.test(x));
  if (i < 0 || lines[i + 1]?.replaceAll(' ', '') !== ',' + industries.join(','))
    throw Error('Expected French daily value-weighted industry returns');
  const needed = new Set(dates),
    out = new Map();
  for (const line of lines.slice(i + 2)) {
    if (!line) break;
    const [raw, ...values] = line.split(',').map((x) => x.trim());
    if (!/^\d{8}$/.test(raw)) throw Error('Invalid industry date ' + raw);
    const day = raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6);
    if (!needed.has(day)) continue;
    if (
      out.has(day) ||
      values.length !== industries.length ||
      values.some((x) => !x || !Number.isFinite(+x) || +x <= -99.99)
    )
      throw Error('Invalid, duplicate or missing industry values ' + day);
    out.set(
      day,
      values.map((x) => Number(x) / 100),
    );
  }
  for (const d of needed) if (!out.has(d)) throw Error('Missing industry session ' + d);
  return out;
}
export function marketState(close, ema, prior) {
  if (close > ema && ema > prior) return 'bull';
  if (close < ema && ema < prior) return 'bear';
  return 'range';
}
function correlation(x, y) {
  const mean = (a) => a.reduce((sum, z) => sum + z, 0) / a.length;
  const mx = mean(x),
    my = mean(y);
  let xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] - mx,
      b = y[i] - my;
    xx += a * a;
    yy += b * b;
    xy += a * b;
  }
  return xx > 1e-18 && yy > 1e-18 ? xy / Math.sqrt(xx * yy) : null;
}
const change = (bars, i) => bars[i].close / bars[i - 1].close - 1;

// Use only the 50 sessions through T-1 for the proxy. T's sector return
// and T's volume are available at the close, before the next open.
export function features(src, i, spy, si, returns, fixed) {
  const bars = src.slice,
    index = spy.slice;
  const vol = bars.slice(i - 20, i).reduce((s, b) => s + b.volume, 0) / 20;
  const rvol = vol > 0 ? bars[i].volume / vol : null;
  const stock = [],
    sector = industries.map(() => []);
  const trailing = industries.map(() => 1);
  const short = [];
  for (let k = -50; k <= 0; k++) {
    const d = bars[i + k].tradeDate;
    if (index[si + k]?.tradeDate !== d) throw Error('Unaligned SPY history ' + d);
    const rf = change(index, si + k);
    const xs = returns?.get(d);
    if (returns && !xs) throw Error('Missing industry session ' + d);
    if (k < 0) {
      stock.push(change(bars, i + k) - rf);
      xs?.forEach((v, j) => sector[j].push(v - rf));
    }
    if (k > -20) {
      short.push(change(bars, i + k));
      xs?.forEach((v, j) => (trailing[j] *= 1 + v));
    }
  }
  const avg = short.reduce((a, b) => a + b, 0) / 20;
  const sigma = Math.sqrt(short.reduce((s, x) => s + (x - avg) ** 2, 0) / 19);
  let best = -1,
    rho = null;
  if (fixed !== undefined) {
    best = industries.indexOf(fixed);
  } else if (returns) {
    sector.forEach((xs, j) => {
      const c = correlation(stock, xs);
      if (c !== null && c > (rho ?? 0)) {
        best = j;
        rho = c;
      }
    });
  }
  const excess = best < 0 ? null : 100 * (trailing[best] - index[si].close / index[si - 20].close);
  const state = marketState(index[si].close, spy.scan.emaSlow[si], spy.scan.emaSlow[si - 10]);
  return {
    rvol,
    sigmaPct: 100 * sigma,
    sector: industries[best] ?? null,
    rho,
    sectorExcess: excess,
    state,
  };
}
export function decide(f, rules) {
  let reject = null;
  if (rules.volume && (f.rvol === null || f.rvol < 1.2)) reject = 'volume';
  else if (rules.sector && !(f.sectorExcess > 0)) reject = 'sector';
  else if (rules.regime && f.state === 'bear') reject = 'bear';
  const size = rules.dynamic && f.sigmaPct > 3 ? 3 / f.sigmaPct : 1;
  return { reject, riskScale: size * (rules.regime && f.state === 'range' ? 0.5 : 1) };
}
