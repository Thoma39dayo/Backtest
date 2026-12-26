import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, without } from './alpha31/sim.mjs';
import { forward, design } from './alpha31/experiments.mjs';
import { summary, bootstrap, matched } from './alpha31/metrics.mjs';
import { rank30 } from './rank30.mjs';
function example(n = 8) {
  const q = {
    symbol: 'A',
    stop: 97,
    rs: 10,
    rsRank: 1,
    rank: 1,
    size: 4,
    kinds: ['volumeBreak'],
    base: true,
    score: 88,
    sector: 'x',
    level: 99,
  };
  const history = { A: [] };
  const days = Array.from({ length: n }, (_, i) => {
    history.A.push({
      o: 100,
      h: 101,
      l: 99,
      c: 100,
      e9: 90,
      e10: 90,
      e20: 90,
      atr: 1,
      active: true,
      r: 0,
      run: 52,
    });
    return {
      date: '2021-01-' + String(i + 1).padStart(2, '0'),
      year: 2021,
      open: [100, 100],
      close: [100, 100],
      state: 'bull',
      signals: i ? [] : [q],
    };
  });
  return { days, history };
}
test('T+1, initial stop before ambiguous high, no exit-bar MFE credit', () => {
  const a = example();
  a.history.A[1].l = 94;
  a.history.A[1].h = 120;
  const r = simulation(a);
  assert.equal(r.trades[0].entryDate, a.days[1].date);
  assert.equal(r.trades[0].reason, 'stop');
  assert.ok(r.trades[0].r < -1);
  assert.equal(r.trades[0].mfe, 0);
});
test('next open gap exceeds 1R and no future extremes counted', () => {
  const a = example();
  Object.assign(a.history.A[2], { o: 85, l: 80, h: 180 });
  const t = simulation(a).trades[0];
  assert.ok(t.r < -4 && t.mfe < 1);
  assert.equal(t.reason, 'gap');
});
test('3R trigger, strict reversal, BE only, and truly untrimmed are distinct', () => {
  const a = example();
  Object.assign(a.history.A[2], { h: 112, l: 99, c: 110 });
  const one = simulation(a),
    be = simulation(a, { exit: 'BE' }),
    none = simulation(a, { exit: 'none' });
  assert.equal(one.trades[0].reason, 'reversal');
  assert.ok(one.trades[0].pnl > be.trades[0].pnl);
  assert.equal(none.trades[0].reason, 'year');
  summary(one);
});
test('missing future quotes leave earlier fills intact and cannot create a free liquidation', () => {
  const a = example();
  delete a.history.A[5];
  delete a.history.A[6];
  delete a.history.A[7];
  const r = simulation(a);
  assert.equal(r.writes, 1);
  assert.equal(r.decisions[0].status, 'filled');
  assert.ok(summary(r).stock < -10000);
});
test('fund stock and ETF jointly and reconcile under both costs', () => {
  for (const k of [5, 10]) {
    const a = example();
    a.days[1].close = [120, 85];
    a.days[1].state = 'bear';
    const r = simulation(a, { core: 'adaptive', cap: 0.8, risk: 0.01 }, k);
    assert.ok(r.curve.every((d) => d.stock + d.core <= 1 + 1e-9));
    const s = summary(r);
    assert.ok(Math.abs(s.final - 1e5 - s.stockGross - s.etfGross + s.cost) < 1e-6);
    const m = matched(a, r.curve, k, (...args) => simulation(a, ...args));
    assert.ok(Math.abs(s.util - m.matchedUse) < 1e-4);
  }
});
test('pyramids require a profitable next open, never add down, cap at two, recalculate risk', () => {
  const a = example();
  for (let i = 2; i < 8; i++) {
    const o = 100 + 4 * (i - 2);
    Object.assign(a.history.A[i], { o, h: o + 5, l: o - 0.1, c: o + 4 });
  }
  const config = { add: 'r1', risk: 0.001, guard: true };
  const r = simulation(a, config);
  summary(r);
  assert.equal(r.adds.length, 2);
  assert.ok(r.adds.every((x) => x.openRisk <= 0.02 && x.positionRisk > 0 && x.price > x.avg));
  a.history.A[3].o = 93;
  assert.equal(simulation(a, config).adds.length, 0);
});
test('future outcomes affect diagnostics alone, incomplete horizons remain censored', () => {
  const a = example(),
    r = simulation(a),
    b = forward(a, r.decisions, 'volumeBreak');
  a.history.A[5].c = 75;
  const r2 = simulation(a),
    b2 = forward(a, r2.decisions, 'volumeBreak');
  assert.deepEqual(r.curve.slice(0, 5), r2.curve.slice(0, 5));
  assert.notEqual(b.rows[0].ret, b2.rows[0].ret);
  assert.equal(b.rows[1].ret, undefined);
});
test('deletion recomputes midranks exactly, including ties', () => {
  const scans = new Map(),
    ranks = new Map();
  for (const [rank, symbol] of ['A', 'B', 'C', 'D'].entries()) {
    scans.set(symbol, {
      active: new Set(['x']),
      idx: new Map([['x', 51]]),
      slice: Array.from({ length: 52 }, (_, j) => ({ high: 200, close: 50 + j * rank, volume: 50 })),
    });
    ranks.set(symbol, { rank: rank + 1, score: rank < 2 ? 10 : 5 - rank });
  }
  const full = rank30(ranks, scans, 'x'),
    old = full.get('B');
  ranks.delete('B');
  const part = rank30(ranks, scans, 'x');
  for (const [s, q] of part)
    assert.ok(
      Math.abs(
        q.score - without(full.get(s), [2, old.rs, old.efficiency, old.distance, old.dollars]).score,
      ) < 1e-6,
    );
});
test('deterministic blocks and pre-2021 factor eligibility', () => {
  const a = example();
  const x = design(a.days);
  a.days[0].signals[0].score = 0;
  assert.deepEqual(design(a.days), x);
  const v = [0.1, -0.02, 0.01];
  assert.deepEqual(bootstrap(v), bootstrap(v));
});
