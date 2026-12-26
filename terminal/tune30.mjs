import { checksum, runPortfolio } from './portfolio.mjs';
import { sample } from './walk28.mjs';
import { metrics28 } from './analysis28.mjs';
import { relaxed } from './research.mjs';
import { screens30 } from './rank30.mjs';
export function simulate30(data, window, capital, screen, slip, extra = {}) {
  return runPortfolio(data.series, {
    ...window,
    capital,
    universe: data.universe,
    synthetic: data.synthetic,
    partial: true,
    variant: 'dual',
    lab: { rules: { regime: true } },
    strategy: relaxed,
    costs: { slippagePct: slip },
    validation28: true,
    research30: { screen, ...extra },
  });
}
export function choose30(scores) {
  const valid = scores.filter((s) => s.id !== 'B' && s.count >= 100 && Number.isFinite(s.sharpe));
  return (
    valid.sort((a, b) => b.sharpe - a.sharpe || a.dd - b.dd || a.id.localeCompare(b.id, 'en'))[0]?.id ??
    'P'
  );
}
export async function calibrate30(windows, load, log = () => {}) {
  const candidates = Object.keys(screens30).map((id) => ({ id, parts: [], balance: 100000 }));
  const audits = [];
  for (const w of windows) {
    const data = await load(w);
    log('training', w.from, w.to);
    let hash;
    for (const c of candidates) {
      const r = simulate30(data, w, c.balance, c.id, 0.1);
      hash ??= checksum(r.sources);
      if (hash !== checksum(r.sources)) throw Error('Training inputs changed');
      c.parts.push(sample(r));
      c.balance = r.summary.finalEquity;
    }
    audits.push({ ...w, hash, coverage: data.coverage });
  }
  const scores = candidates.map((c) => ({ id: c.id, ...metrics28(c.parts, 100000).summary }));
  return { audits, scores, selected: choose30(scores) };
}
