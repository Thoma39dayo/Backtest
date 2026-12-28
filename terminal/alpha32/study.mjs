import { simulation, key } from '../alpha31/sim.mjs';
import { summary, returns, stats, matched, bootstrap, periods } from '../alpha31/metrics.mjs';
import { mean } from '../alpha31/tape.mjs';
import { forward } from '../alpha31/experiments.mjs';
import { reject30 } from '../rank30.mjs';
import { baskets, monthly, augment } from './rules.mjs';
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const pct = (a, f) => (a.length ? 100 * mean(a.map((x) => +f(x))) : null);
export function quantile(a, q) {
  if (!a.length) return null;
  const x = a.toSorted((a, b) => a - b),
    j = (x.length - 1) * q,
    i = Math.floor(j);
  return x[i] + (j - i) * (x[Math.ceil(j)] - x[i]);
}
function aggregate(rows, n, group) {
  const a = rows.filter((x) => Number.isFinite(x.ret)),
    ret = a.map((x) => x.ret);
  const days = [...Map.groupBy(a, (x) => x.date).values()].map((b) => mean(b.map((x) => x.excess)));
  return {
    n,
    group,
    total: rows.length,
    usable: a.length,
    dates: days.length,
    avg: mean(ret),
    median: quantile(ret, 0.5),
    win: pct(a, (x) => x.ret > 0),
    p10: quantile(ret, 0.1),
    p90: quantile(ret, 0.9),
    meanR: mean(a.map((x) => x.R).filter(Number.isFinite)),
    mfe: mean(a.map((x) => x.mfe)),
    mae: mean(a.map((x) => x.mae)),
    excess: mean(a.map((x) => x.excess)),
    dateExcess: mean(days),
    beats: pct(a, (x) => x.excess > 0),
  };
}
export function labels(tape, decisions) {
  const out = [],
    index = new Map(tape.days.map((d, i) => [d.date, i]));
  const signals = forward(tape, decisions, 'P').rows;
  const eligible = new Map(decisions.map((o) => [key(o.q, o.date), !reject30(o.q, 'P')]));
  for (const x of signals) {
    const t = index.get(x.date),
      d = tape.days[t];
    x.reopen = d.state === 'bear' && d.reopen === 'range';
    x.eligible = eligible.get(key(x, x.date));
    if (x.ret != null) {
      x.passive =
        100 *
        ((mean(tape.days[t + x.n].close.map((c, i) => c / tape.days[t + 1].open[i])) * 0.9995) / 1.0005 -
          1);
      x.excess = x.ret - x.passive;
    }
  }
  for (const [n, a] of Map.groupBy(signals, (x) => x.n)) {
    for (const [group, sample] of [
      ['All', a],
      ['Filled', a.filter((x) => x.status === 'filled')],
      ['Bear', a.filter((x) => x.status === 'bear')],
      ['BearRS', a.filter((x) => x.status === 'bear' && x.eligible)],
      ['Reopen', a.filter((x) => x.status === 'bear' && x.eligible && x.reopen)],
      ['Stay', a.filter((x) => x.status === 'bear' && x.eligible && !x.reopen)],
      ['Slots', a.filter((x) => x.status === 'slots')],
      ['Capital', a.filter((x) => x.status === 'capital')],
    ]) {
      out.push(aggregate(sample, n, group));
    }
  }
  return { diagnostics: out, signals };
}
function metrics(r) {
  if (r.decisions) return summary(r);
  const a = r.trades,
    stock = sum(a, (x) => x.pnl),
    cost = sum(a, (x) => x.cost),
    final = r.curve.at(-1).equity;
  if (Math.abs(final - 100000 - stock) > 1e-5) throw Error('Position ledger');
  const loss = -sum(a, (x) => Math.min(0, x.pnl));
  return {
    ...stats(returns(r.curve)),
    final,
    stock,
    cost,
    util: 100 * mean(r.curve.map((x) => x.stock)),
    trades: a.length,
    pf: loss ? sum(a, (x) => Math.max(0, x.pnl)) / loss : null,
    ev: mean(a.map((x) => x.pnl)),
    winRate: pct(a, (x) => x.pnl > 0),
    checks: r.checks,
    stale: r.stale,
    writes: r.writes,
  };
}
export function bridge(p, r, tape) {
  const map = (a) => new Map(a.trades.map((x) => [key(x, x.signalDate), x.pnl])),
    before = map(p),
    after = map(r);
  const weak = new Set(p.decisions.filter((x) => x.status === 'bear').map((x) => key(x.q, x.date)));
  const newer = [...after].filter(([k]) => !before.has(k)),
    dropped = [...before].filter(([k]) => !after.has(k));
  const opened = newer.filter(([k]) => weak.has(k));
  const common = [...after].filter(([k]) => before.has(k));
  const extra = sum(newer, (x) => x[1]),
    lost = -sum(dropped, (x) => x[1]),
    resized = sum(common, ([k, pnl]) => pnl - before.get(k));
  const delta = r.curve.at(-1).equity - p.curve.at(-1).equity;
  if (Math.abs(delta - extra - lost - resized) > 1e-5) throw Error('Attribution');
  return {
    added: newer.length,
    weak: opened.length,
    weakPnl: sum(opened, (x) => x[1]),
    extra,
    dropped: dropped.length,
    lost,
    resized,
    delta,
  };
}
export function study(old, tape, industry) {
  augment(tape, industry);
  const configs = {
    Original: {},
    P: {},
    Reopen: { regime: 'reopen' },
    AllBear: { allowBear: true },
    Adaptive: { regime: 'adaptive' },
    Rotation: { tilt: ['rotation'] },
    Leader: { tilt: ['leader'] },
    Dual: { tilt: ['dual'] },
    S: { core: 'fixed', passive: true },
  };
  const settings = {
    Momentum: {},
    N8: { n: 8 },
    N12: { n: 12 },
    L105: { lookback: 105 },
    L147: { lookback: 147 },
  };
  const books = new Map([105, 126, 147].map((n) => [n, baskets(tape, n)]));
  const counts = { runs: 0, checks: 0, stale: 0, writes: 0 };
  function checked(r) {
    counts.runs++;
    for (const k of ['checks', 'stale', 'writes']) counts[k] += r[k];
    return r;
  }
  function run(id, bps, opt = {}, from = 2021, to = 2024) {
    const s = settings[id];
    if (s) return checked(monthly(tape, books.get(s.lookback ?? 126), bps, { ...s, ...opt }, from, to));
    return checked(
      simulation(id === 'Original' ? old : tape, { ...configs[id], ...opt }, bps, from, to),
    );
  }
  const walk = [],
    byYear = {};
  for (let y = 2021; y <= 2024; y++) {
    const fits = ['P', 'Reopen', 'Adaptive']
      .map((id) => ({ id, ...metrics(run(id, 10, {}, y - 3, y - 1)) }))
      .filter((x) => x.trades >= 100)
      .sort((a, b) => b.sharpe - a.sharpe || a.dd - b.dd);
    const chosen = fits[0]?.id ?? 'P';
    byYear[y] = configs[chosen];
    walk.push({ year: y, chosen, fit: fits.map(({ id, sharpe, trades }) => ({ id, sharpe, trades })) });
  }
  configs.Walk = { byYear };
  const rows = [],
    daily = [],
    trades = [],
    stress = [],
    attribution = [],
    random = [];
  const keep = {};
  for (const id of [...Object.keys(configs), ...Object.keys(settings)]) {
    for (const bps of [5, 10]) {
      const r = run(id, bps),
        m = metrics(r);
      const base = id === 'Original' ? old : tape;
      const { daily: ref, ...bench } = matched(base, r.curve, bps, (...args) =>
        checked(simulation(base, ...args)),
      );
      const band = bootstrap(
        returns(r.curve),
        ref.map((v, i) => v / (ref[i - 1] ?? 1e5) - 1),
      );
      if (Math.abs(bench.matchedUse - m.util) > 0.0001) throw Error('Matching ' + id);
      const annual = periods(r.curve, 4);
      const row = { id, bps, ...m, ...bench, excess: m.cagr - bench.fixed, ...band, ...annual };
      rows.push(row);
      if (bps === 5) keep[id] = r;
      daily.push(
        ...r.curve.map((x, i) => ({
          id,
          bps,
          date: x.date,
          equity: x.equity,
          matched: ref[i],
          dd: 100 * x.dd,
          invested: 100 * (x.stock + x.core),
        })),
      );
      trades.push(...r.trades.map((x) => ({ id, bps, ...x })));
      if (['Reopen', 'AllBear', 'Adaptive', 'Leader', 'Rotation', 'Dual', 'Walk'].includes(id))
        attribution.push({ id, bps, ...bridge(bps === 5 ? keep.P : keep.P10, r, tape) });
      if (id === 'P' && bps === 10) keep.P10 = r;
    }
  }
  for (const r of rows) {
    const normal = rows.find((x) => x.id === r.id && x.bps === 5),
      high = rows.find((x) => x.id === r.id && x.bps === 10);
    r.review = !!(
      normal.cagr >= 15 &&
      normal.dd <= 20 &&
      normal.sharpe >= 1 &&
      normal.pf >= 1.5 &&
      normal.excess > 0 &&
      normal.excess05 > 0 &&
      high.excess > 0 &&
      high.cagr > 0
    );
  }
  for (const id of ['P', 'Reopen', 'Momentum']) {
    const a = keep[id].trades,
      top = a.filter((x) => x.pnl > 0).toSorted((a, b) => b.pnl - a.pnl);
    function record(kind, item, opt) {
      for (const bps of [5, 10]) {
        const r = run(id, bps, opt),
          m = metrics(r);
        if (r.trades.some((x) => opt.omit === x.symbol || opt.excluded?.has(key(x, x.signalDate))))
          throw Error('Omission');
        stress.push({
          id,
          kind,
          item,
          bps,
          cagr: m.cagr,
          dd: m.dd,
          sharpe: m.sharpe,
          pf: m.pf,
          trades: m.trades,
          final: m.final,
        });
      }
    }
    for (const n of [1, 3, 5]) {
      const list = top.slice(0, n).map((x) => key(x, x.signalDate));
      record('top' + n, list.join('|'), { excluded: new Set(list) });
    }
    for (const omit of new Set(a.map((x) => x.symbol))) record('symbol', omit, { omit });
  }
  for (let i = 1; i <= 200; i++) {
    const seed = 32000 + i;
    for (const bps of [5, 10]) {
      const { cagr, dd, sharpe, util } = metrics(run('Momentum', bps, { seed }));
      random.push({ seed, bps, cagr, dd, sharpe, util });
    }
  }
  const { signals, diagnostics } = labels(tape, keep.P.decisions);
  return {
    rows,
    daily,
    trades,
    signals,
    diagnostics,
    stress,
    random,
    walk,
    attribution,
    counts,
    coverage: { before: old.coverage, after: tape.coverage },
  };
}
