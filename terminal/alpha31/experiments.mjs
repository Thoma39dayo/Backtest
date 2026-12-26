import { mean, tags, corr, factors } from './tape.mjs';
import { summary, returns, bootstrap, periods, market, matched } from './metrics.mjs';
import { key, sum, simulation } from './sim.mjs';
import protocol from './protocol.json' with { type: 'json' };
export function design(days) {
  const train = days.filter((d) => d.year <= 2020).flatMap((d) => d.signals.filter((q) => q.base));
  const cols = ['score', ...factors];
  const correlations = {},
    retain = ['score'];
  for (const k of cols) {
    const field = (name) => train.map((q) => q[name]);
    correlations[k] = Object.fromEntries(cols.map((j) => [j, corr(field(k), field(j))]));
    if (k !== 'score' && retain.every((j) => Math.abs(correlations[k][j]) < 0.65)) retain.push(k);
  }
  const variants = {};
  function add(id, group, c) {
    variants[id] = { group, ...c };
  }
  for (const screen of ['B', 'P', 'Q', 'L']) add(screen, '基準', { screen });
  for (const factor of factors) add(factor, '選股', { tilt: [factor] });
  if (retain.length >= 3) add('Blend', '選股', { tilt: retain.slice(1) });
  for (const setup of tags) add(setup, '入市', { setup });
  for (const cap of [50, 65, 80]) add('Cap' + cap, '資金', { cap: cap / 100 });
  for (const risk of [75, 100]) add('Risk' + risk, '資金', { risk: risk / 10000 });
  add('Guard', '資金', { guard: true });
  for (const name of ['confirm', 'breakout', 'consolidate', 'r1', 'r2'])
    add('Add-' + name, '加倉', { add: name, guard: true });
  for (const exit of ['none', 'BE', 'atr', 'ema10', 'ema20', 'chandelier', 'time', 'failed'])
    add(exit, '離場', { exit });
  for (const regime of ['m20', 'm50', 'm200', 'adaptive']) add(regime, '市況', { regime });
  add('X', '候選', { guard: true, exit: 'BE' });
  for (const core of ['fixed', 'adaptive']) {
    const id = core === 'fixed' ? 'S' : 'D';
    add(id, '核心', { core, passive: true });
    for (const name of ['B', 'P', 'L', 'X'])
      add(id + name, '組合', { ...variants[name], group: '組合', core });
  }
  for (const [i, id] of ['SPY', 'QQQ', 'Mix'].entries())
    add(id, '被動', { core: 'fixed', single: i < 2 ? i : null, weight: 1, passive: true });
  for (const cap of [30, 35, 40])
    for (const risk of [40, 50, 60])
      if (cap !== 35 || risk !== 50)
        add('H' + cap + '-' + risk, '穩定性', { cap: cap / 100, risk: risk / 1e4 });
  return { variants, retain, correlations, trainN: train.length };
}
export function forward(tape, orders, id) {
  const rows = [];
  for (const { q, t, status, date } of orders) {
    const a = tape.history[q.symbol],
      b = a[t + 1],
      entry = b?.o * 1.0005;
    const risk = entry ? Math.max(0.01, Math.min(0.04, 1 - q.stop / entry)) : null;
    for (const n of [5, 10, 20, 40]) {
      const r = {
        id,
        date,
        symbol: q.symbol,
        sector: q.sector,
        status,
        n,
        score: q.score,
        sectorRS: q.sectorRS,
        flow: q.flow,
        compression: q.compression,
        quality: q.quality,
      };
      const block = Array.from(a.slice(t + 1, t + 1 + n));
      if (block.length === n && block.every(Boolean)) {
        const ret = (block.at(-1).c * 0.9995) / entry - 1;
        Object.assign(r, {
          ret: 100 * ret,
          mfe: 100 * (Math.max(...block.map((x) => x.h)) / entry - 1),
          mae: 100 * (Math.min(...block.map((x) => x.l)) / entry - 1),
          R: b.o > q.stop ? ret / risk : null,
          false5: ['volumeBreak', 'vcp', 'tight'].includes(id)
            ? 100 * Number(block[4].c <= q.level)
            : null,
        });
      }
      rows.push(r);
    }
  }
  const groups = [];
  for (const [n, arr] of Map.groupBy(rows, (r) => r.n)) {
    const filled = mean(arr.filter((r) => r.status === 'filled' && r.ret != null).map((r) => r.ret));
    for (const [status, a] of [
      ['all', arr],
      ['rejected', arr.filter((r) => r.status !== 'filled')],
      ...Map.groupBy(arr, (r) => r.status),
    ]) {
      const one = (k) => mean(a.map((r) => r[k]).filter(Number.isFinite));
      groups.push({
        id,
        n,
        status,
        count: a.length,
        usable: a.filter((r) => r.ret != null).length,
        ret: one('ret'),
        mfe: one('mfe'),
        mae: one('mae'),
        r: one('R'),
        false5: one('false5'),
        spread: one('ret') != null && filled != null ? one('ret') - filled : null,
      });
    }
  }
  return { rows, groups };
}
export function research(tape, legacy, archive) {
  const { days, coverage } = tape,
    design31 = design(days),
    { variants } = design31;
  const counts = { runs: 0, checks: 0, stale: 0, writes: 0 };
  function run(...args) {
    const r = simulation(tape, ...args);
    counts.runs++;
    for (const k of ['checks', 'stale', 'writes']) counts[k] += r[k];
    return r;
  }
  const walk = [],
    byYear = {};
  for (let y = 2021; y <= 2024; y++) {
    const train = protocol.rollingMenu.map((id) => ({
      id,
      ...summary(run(variants[id], 10, y - 3, y - 1)),
    }));
    const chosen =
      train
        .filter((x) => x.trades >= 100 && x.sharpe != null)
        .sort((x, y) => y.sharpe - x.sharpe || x.dd - y.dd || x.id.localeCompare(y.id))[0]?.id ?? 'P';
    byYear[y] = variants[chosen];
    walk.push({ year: y, chosen, train, test: [5, 10].map((k) => summary(run(byYear[y], k, y, y))) });
  }
  variants.Walk = { group: '滾動', byYear };
  const results = {},
    observations = [],
    groups = [],
    regimes = {},
    stress = [],
    omit = [],
    old = [];
  function pair(c) {
    return [5, 10].map((cost) => summary(run(c, cost)));
  }
  for (const [id, c] of Object.entries(variants)) {
    const resultsAt = [];
    for (const cost of [5, 10]) {
      const r = run(c, cost),
        s = summary(r),
        { daily, ...m } = matched(tape, r.curve, cost, run);
      resultsAt.push({
        ...s,
        ...m,
        excess: s.cagr - m.fixed,
        residual: s.cagr - m.lag,
        annual: periods(r.curve, 4),
        mc: bootstrap(returns(r.curve), returns(daily.map((equity) => ({ equity })))),
      });
      if (cost === 10) continue;
      if (tags.includes(id) || id === 'P') {
        const z = forward(tape, r.decisions, id);
        groups.push(...z.groups);
        observations.push(...z.rows);
      }
      if (id === 'P' || c.regime) regimes[id] = market(days, r.curve);
      results[id] = {
        id,
        matched: daily,
        group: c.group,
        metrics: resultsAt,
        monthly: periods(r.curve, 7),
        daily: r.curve.map((d) => [
          d.equity,
          d.dd * 100,
          d.stock * 100,
          d.core * 100,
          d.risk * 100,
          d.etf,
        ]),
        trades: r.trades,
        adds: r.adds,
      };
    }
    console.log(
      id,
      ...resultsAt.map((z) =>
        [z.cagr, z.dd, z.sharpe, z.pf, z.excess].map((v) => v?.toFixed(2)).join('/'),
      ),
    );
  }
  const opportunity = [];
  for (const id of ['P', ...tags]) {
    for (const [restriction, patch] of Object.entries({
      slots: { slots: 100 },
      capital: { cap: 1 },
      bear: { allowBear: true },
    })) {
      const metrics = pair({ ...variants[id], ...patch });
      opportunity.push({
        id,
        restriction,
        delta: metrics[0].cagr - results[id].metrics[0].cagr,
        metrics,
      });
    }
  }
  // Post-hoc diagnostics only. No reselection or fitting.
  for (const id of ['P', 'X', 'sectorRS', 'adaptive']) {
    const a = results[id].trades;
    for (const n of [1, 3, 5]) {
      const skip = a
        .filter((t) => t.pnl > 0)
        .sort((a, b) => b.pnl - a.pnl)
        .slice(0, n)
        .map((t) => key(t, t.signalDate));
      stress.push({ id, n, skip, metrics: pair({ ...variants[id], excluded: new Set(skip) }) });
    }
    const names = new Set(a.map((t) => t.symbol));
    for (const symbol of names) {
      // Adaptive breadth is a market input. Exclude from the investable pool, holding that market series fixed.
      const metrics = pair({ ...variants[id], omit: symbol });
      omit.push({ id, symbol, metrics });
    }
  }
  if (archive)
    for (const p of archive.plans)
      for (const [j, r] of p.runs.entries()) {
        const curve = r.parts
          .flatMap((w) => w.days)
          .map((d, i) => ({
            ...d,
            t: days.length - results.P.daily.length + i,
            stock: d.stockPct / 100,
            core: d.corePct / 100,
          }));
        if (curve.some((d) => days[d.t].date !== d.date)) throw Error('Archive calendar mismatch');
        const stock = sum(r.parts, (w) => sum(w.trades, (x) => x.pnl)),
          etf = sum(r.parts, (w) => w.core);
        if (Math.abs(curve.at(-1).equity - 1e5 - stock - etf) > 0.1)
          throw Error('Archive reconciliation');
        const cagr = 100 * ((curve.at(-1).equity / 1e5) ** (252 / curve.length) - 1),
          { daily, ...match } = matched(tape, curve, 5 * (1 + j), run);
        old.push({
          id: p.id,
          costBps: 5 * (1 + j),
          cagr,
          stock,
          etf,
          cost: sum(r.parts, (w) => w.cost),
          ...match,
          excess: cagr - match.fixed,
          residual: cagr - match.lag,
        });
      }
  const dates = days.filter((d) => d.year >= 2021).map((d) => d.date);
  return {
    observations,
    report: {
      protocol,
      coverage,
      legacy,
      old,
      ...design31,
      walk,
      results,
      dates,
      fields: ['equity', 'drawdownPct', 'stockPct', 'corePct', 'riskPct', 'etfNetCum'],
      groups,
      regimes,
      stress,
      omit,
      opportunity,
      counts: {
        counterfactuals: opportunity.length,
        ...counts,
        variants: Object.keys(results).length,
        legacy: legacy.length,
        archived: old.length / 2,
      },
    },
  };
}
