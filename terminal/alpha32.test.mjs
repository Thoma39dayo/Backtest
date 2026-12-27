import test from 'node:test';
import assert from 'node:assert/strict';
import { linkRoster, reopen, monthly, baskets } from './alpha32/rules.mjs';
import { labels, quantile, bridge } from './alpha32/study.mjs';
import roster from './members27.json' with { type: 'json' };
import aliases from './alpha32/aliases.json' with { type: 'json' };
test('Ticker links conserve membership at boundaries, with no mutation', () => {
  const after = linkRoster(roster);
  for (const { old, now } of aliases) {
    assert.equal(after[now][0].from, roster[old][0].from);
    assert.equal(after[now][0].to, roster[now][0].to);
    assert.equal(after[old], undefined);
  }
  const bad = structuredClone(roster);
  bad.ABC[0].to = '2023-08-31';
  assert.throws(() => linkRoster(bad));
});
test('Recovery only releases blocked signals at range risk', () => {
  for (const state of ['range', 'bull', 'bear'])
    for (const adaptive of ['range', 'bull', 'bear'])
      assert.equal(
        reopen({ state, adaptive }),
        state === 'bear' && adaptive !== 'bear' ? 'range' : state,
      );
});
function fixture() {
  const days = ['2021-01-29', '2021-02-01', '2021-02-02', '2021-02-03', '2021-02-04', '2021-02-05'].map(
    (date) => ({ year: 2021, date, open: [100, 100], close: [101, 101] }),
  );
  const history = {};
  for (const s of ['A', 'B', 'C'])
    history[s] = days.map(() => ({ active: true, o: 100, c: 100, h: 101, l: 99 }));
  return { days, history };
}
const book = new Map([[0, [{ symbol: 'A' }, { symbol: 'B' }, { symbol: 'C' }]]]);
test('Momentum signal excludes final month and future bars', () => {
  const days = Array.from({ length: 128 }, (_, i) => ({
    date: i === 127 ? '2021-02-01' : '2021-01-29',
  }));
  const history = {
    A: days.map((_, i) => ({ c: i === 105 ? 120 : 100, run: i + 1, active: true })),
    B: days.map((_, i) => ({ c: 100, run: i + 1, active: true })),
  };
  const a = baskets({ days, history });
  assert.equal(a.get(126)[0].symbol, 'A');
  history.A[126].c = 5;
  history.B[127].c = 1000;
  assert.deepEqual(baskets({ days, history }), a);
  history.A[126].run = 2;
  assert.equal(baskets({ days, history }).get(126).length, 1);
});
test('Next open sizing, full round-trip friction and annual close', () => {
  for (const fee of [5, 10]) {
    const x = fixture();
    x.history.A[0].c = 20;
    const r = monthly(x, book, fee, { n: 1 });
    assert.equal(r.trades[0].entryDate, x.days[1].date);
    assert.equal(r.trades[0].qty, 350);
    assert.ok(Math.abs(r.curve.at(-1).equity - (1e5 - 7 * fee)) < 1e-7);
    assert.equal(r.curve.at(-1).stock, 0);
  }
});
test('No hindsight substitute on a missing open, and missing final price writes off', () => {
  const x = fixture();
  delete x.history.A[1];
  assert.equal(monthly(x, book, 5, { n: 1 }).trades.length, 0);
  const y = fixture();
  delete y.history.A[5];
  const r = monthly(y, book, 5, { n: 1 });
  assert.equal(r.writes, 1);
  assert.ok(r.trades[0].pnl < -35000);
});
test('Exclude before selecting; stale position exits at next available open', () => {
  const x = fixture();
  delete x.history.B[2];
  x.history.B[3].o = 70;
  const r = monthly(x, book, 5, { n: 1, excluded: new Set(['A/2021-01-29']) });
  assert.equal(r.trades[0].symbol, 'B');
  assert.equal(r.trades[0].exitDate, x.days[3].date);
  assert.ok(r.trades[0].pnl < -10500);
});
test('Monthly sampling is reproducible and never mutates its candidate set', () => {
  const x = fixture(),
    opt = { seed: 42, n: 2 };
  assert.deepEqual(monthly(x, book, 5, opt), monthly(x, book, 5, opt));
  assert.equal(book.get(0)[0].symbol, 'A');
});
test('Future labels use identical horizons and censor the sample tail', () => {
  const t = fixture(),
    o = {
      q: { symbol: 'A', rs: 1, rsRank: 1, size: 3, stop: 97 },
      date: t.days[0].date,
      t: 0,
      status: 'bear',
    };
  const x = labels(t, [o]);
  assert.equal(x.signals.length, 4);
  assert.ok(Math.abs(x.signals[0].excess + 0.9995 / 1.0005) < 1e-9);
  assert.equal(x.signals[1].ret, undefined);
  assert.equal(quantile([4, 2], 0.5), 3);
});
test('Trade bridge reconciles replacements, dropped losses and resized holdings', () => {
  const t = (symbol, pnl) => ({ symbol, pnl, signalDate: 'x' });
  const p = {
    trades: [t('A', 10), t('B', -20)],
    decisions: [{ status: 'bear', q: { symbol: 'C' }, date: 'x' }],
    curve: [{ equity: 99990 }],
  };
  const r = { trades: [t('A', 8), t('C', 1)], curve: [{ equity: 100009 }] };
  assert.equal(bridge(p, r).delta, 19);
});
