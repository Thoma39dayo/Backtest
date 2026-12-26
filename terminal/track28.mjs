import { round } from './portfolio.mjs';
import { strategies28, arms } from './walk28.mjs';

// Read-only report built from the same as-of snapshot as the three account statements.
export function track28(portfolios) {
  const { capital, curve, mode } = portfolios.A;
  const days = curve.map(({ date }) => ({ date }));
  const summaries = {},
    events = new Map();
  const ids = Object.keys(arms);
  const key = (date, symbol) => date + '/' + symbol;
  for (const id of ids) {
    const { trades, signals, paper, curve: points, summary, capital: start } = portfolios[id];
    if (!days.length || start !== capital || points.length !== days.length)
      throw Error('A/B/C window mismatch');
    const positions = new Map();
    let closed = 0,
      open = 0;
    for (const t of trades) {
      closed += t.pnl;
      positions.set(key(t.signalDate, t.symbol), { pnl: round(t.pnl), exit: t.exitDate });
    }
    for (const h of paper.holdings) {
      const net = h.realized + h.unrealized;
      open += net;
      positions.set(key(h.signalDate, h.symbol), { pnl: round(net), exit: null });
    }
    const filled = new Map(),
      exits = new Map();
    for (const s of signals) {
      const k = key(s.date, s.symbol);
      if (!events.has(k)) events.set(k, { date: s.date, symbol: s.symbol });
      const row = events.get(k);
      const pos = positions.get(k);
      if (row[id] || Boolean(pos) !== (s.status === 'filled')) throw Error('Signal mismatch ' + k);
      row[id] = { setup: s.setup, status: s.status, entry: s.fillDate, ...pos };
      if (pos) {
        filled.set(s.fillDate, (filled.get(s.fillDate) ?? 0) + 1);
        if (pos.exit) exits.set(pos.exit, (exits.get(pos.exit) ?? 0) + 1);
        positions.delete(k);
      }
    }
    let previous = capital;
    for (const [i, p] of points.entries()) {
      if (days[i].date !== p.date || (i && p.date <= days[i - 1].date))
        throw Error('A/B/C session mismatch');
      days[i][id] = {
        equity: p.equity,
        pnl: round(p.equity - previous),
        grossPct: p.grossPct,
        positions: p.positions,
        entries: filled.get(p.date) ?? 0,
        exits: exits.get(p.date) ?? 0,
      };
      previous = p.equity;
    }
    if (
      positions.size ||
      !Number.isFinite(closed + open) ||
      previous !== summary.finalEquity ||
      Math.abs(previous - capital - closed - open) > 0.0051
    )
      throw Error('Tracking balance mismatch ' + id);
    summaries[id] = {
      label: strategies28[id],
      returnPct: summary.returnPct,
      dd: summary.maxDrawdownPct,
      closed: round(closed),
      open: round(open),
      pending: paper.pending.length,
      count: trades.length,
    };
  }
  const rows = [...events.values()].sort(
    (x, y) => y.date.localeCompare(x.date) || x.symbol.localeCompare(y.symbol),
  );
  for (const row of rows)
    row.different = new Set(ids.map((id) => row[id]?.setup + '/' + row[id]?.status)).size > 1;
  return { version: '2.8.1', mode, capital, summaries, days, rows };
}
