// Presets are fixed before either side of the time split is evaluated.
export const variants = {
  control: 'V2.6 市況回調',
  leaders: '回調 + RS',
  breakout: '放量突破 + RS',
  dual: '回調或突破 + RS',
  breadth: '雙策略 + RS + 寬度',
};

export function participation(scans, diagnostics, date, warmup) {
  let above = 0,
    ready = 0;
  for (const { symbol } of diagnostics) {
    const src = scans.get(symbol),
      i = src.idx.get(date);
    if (!src.active.has(date) || i === undefined || i < warmup) continue;
    ready++;
    if (src.slice[i].close > src.scan.emaSlow[i]) above++;
  }
  return { above, ready, pct: ready ? (100 * above) / ready : null };
}

// Exclude T from the channel high and the volume denominator.
export function breakout(src, i, x, params) {
  const bars = src.slice,
    bar = bars[i];
  if (i < 20 || !x.stages.adr) return { status: 'adr' };
  if (bar.close <= src.scan.emaSlow[i]) return { status: 'below' };
  let high = 0,
    vol = 0;
  for (let j = i - 20; j < i; j++) {
    high = Math.max(high, bars[j].high);
    vol += bars[j].volume;
  }
  if (bar.close <= high) return { status: 'channel' };
  if (vol <= 0 || bar.volume < 1.2 * (vol / 20)) return { status: 'volume' };
  const distance = Math.min(
    params.stopPctMax,
    Math.max(params.stopPctMin, 100 * (1 - bar.low / bar.close)),
  );
  return {
    status: 'pending',
    high,
    signal: { direction: 'LONG', stopPrice: bar.close * (1 - distance / 100) },
  };
}
export function setup(src, i, x, params, variant) {
  if (variant === 'breakout' || ((variant === 'dual' || variant === 'breadth') && !x.signal)) {
    const b = breakout(src, i, x, params);
    return { ...b, kind: 'breakout' };
  }
  return { signal: x.signal, kind: 'pullback' };
}
