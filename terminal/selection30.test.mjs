import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook } from './paper.mjs';
import { runWindow, sample } from './walk28.mjs';
import { rank30, reject30 } from './rank30.mjs';
import { simulate30, choose30 } from './tune30.mjs';
import { quotes30, target30, etf30 } from './core30.mjs';
import { replay30, coreOnly30 } from './study30.mjs';
import { analyse30, scan30, metrics30, passive30 } from './analysis30.mjs';
import { researchBook30 } from './job30.mjs';
import { page30 } from './report30.mjs';
const b = await createBook({ mode: 'demo' }, '2025-12-31');
const w = { from: '2025-01-02', to: '2025-04-30' };
const data = { series: b.series, synthetic: true };
const near = (a, b, eps = 0.000001) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
test('scores use tied percentiles, exclude signal-day turnover and all future bars', () => {
  const rows = new Map(),
    scans = new Map();
  for (const symbol of ['ZZ', 'AA', 'BB']) {
    rows.set(symbol, { rank: 1, score: 1, excess20: 1, excess50: 1 });
    const slice = Array.from({ length: 55 }, (_, i) => ({
      close: 100 + i,
      high: 101 + i,
      volume: i >= 50 ? 99999 : 1,
    }));
    scans.set(symbol, { idx: new Map([['d', 50]]), active: new Set(['d']), slice });
  }
  const a = rank30(rows, scans, 'd');
  assert.deepEqual([...a.keys()], ['AA', 'BB', 'ZZ']);
  assert.equal(a.get('AA').efficiency, 1);
  assert.equal(a.get('AA').dollars, 139.5);
  assert.equal(a.get('AA').score, 50);
  scans.get('AA').slice[51].close *= 100;
  scans.get('BB').slice[50].volume = 0;
  assert.deepEqual(rank30(rows, scans, 'd'), a);
});
test('ranking, top fraction and turnover gates remain separate', () => {
  const x = { size: 12, rsRank: 3, rs: 1, rank: 5, dollars: 4e6 };
  assert.equal(reject30(x, 'P'), null);
  assert.equal(reject30(x, 'Q'), 'quality');
  assert.equal(reject30({ ...x, rank: 4 }, 'L'), 'liquidity');
  assert.equal(reject30({ ...x, rank: 4, dollars: 5e6 }, 'L'), null);
  assert.equal(reject30({ ...x, rsRank: 7 }, 'P'), 'rs');
  assert.equal(reject30({ ...x, rs: 0 }, 'L'), 'rs');
});
test('training selects challengers with enough trades and deterministic ties', () => {
  const t = { count: 100, dd: 4, sharpe: 0.6 };
  assert.equal(
    choose30([
      { ...t, id: 'B', sharpe: 4 },
      { ...t, id: 'Q' },
      { ...t, id: 'L' },
      { ...t, id: 'P', sharpe: 2, count: 99 },
    ]),
    'L',
  );
});
test('unchanged B and cached/uncached rankings match trade for trade', () => {
  const cache = new Map();
  const sim = (screen) => simulate30(data, w, 100000, screen, 0.05, { rankCache: cache });
  assert.deepEqual(sample(sim('B')), sample(runWindow(data, w, 100000, 'dual', {}, 0.05)));
  for (const k of ['P', 'Q', 'L', 'B'])
    assert.deepEqual(sample(sim(k)), sample(simulate30(data, w, 100000, k, 0.05)));
  assert.ok(cache.size > 0);
});
test('ETF prices are mandatory on every day, only actual ETF instruments used', () => {
  const ds = ['t', 'u'],
    SPY = ds.map((tradeDate) => ({ tradeDate, open: 2, close: 2 }));
  assert.throws(() => quotes30({ SPY, QQQ: SPY.slice(0, 1) }, ds), /missing price/);
  assert.deepEqual(quotes30({ SPY }, ds).get('t').open, [2]);
  assert.equal(target30('adaptive', 'bear'), 0.15);
  assert.throws(() => target30('invalid', 'bull'));
});
test('overnight gains, opening rebalances, slippage and settlement are each booked once', () => {
  const c = etf30(0.001);
  let nav = 100000;
  nav += c.open([100, 100], { equity: nav, gross: 0 }, 0.6, 'A');
  near(nav, 99940);
  nav += c.close([110, 100], false, 'A');
  near(nav, 102940);
  nav += c.open([120, 100], { equity: nav, gross: 0 }, 0.6, 'B');
  near(nav, 105940);
  nav += c.close([120, 100], true, 'B');
  near(nav, 105874);
  near(c.net, nav - 100000);
  near(c.cost, 126);
  assert.equal(c.orders.length, 2);
  assert.equal(c.gross, 0);
  const r = etf30(0.001);
  const fee = r.open([100], { equity: 1000, gross: 900 }, 0.6, 'a');
  assert.ok(1000 + fee - 900 - r.gross >= -1e-9);
});
test('ETF targets lag state and buy-and-hold charges both legs', () => {
  const quotes = new Map(['a', 'b', 'c'].map((k) => [k, { open: [100], close: [100] }]));
  const r = coreOnly30(
    quotes,
    [
      { date: 'a', state: 'bear' },
      { date: 'b', state: 'bull' },
      { date: 'c', state: 'range' },
    ],
    100000,
    'adaptive',
    0,
  );
  assert.deepEqual(
    r.orders.slice(0, 3).map((x) => x.target),
    [0.4, 0.15, 0.6],
  );
  const p = passive30([...quotes.values()], [...quotes.keys()], 100000, 0.1, [0]);
  near(p.at(-1).equity, (100000 * 0.999) / 1.001, 0.005);
  assert.equal(metrics30(p, 100000).sharpe, null);
});
test('end-of-window screen is independent of future quotes, excludes benchmarks and supports one day', async () => {
  const d = structuredClone(data),
    snap = scan30(d, w);
  for (const xs of Object.values(d.series)) for (const x of xs) if (x.tradeDate > w.to) x.close *= 100;
  assert.deepEqual(scan30(d, w), snap);
  assert.ok(snap.rows.every((x) => x.symbol !== 'SPY' && x.symbol !== 'QQQ'));
  const book = { ...b, cursor: w.from },
    saved = structuredClone(book);
  const a = await researchBook30(book);
  assert.equal(a.snapshot.date, w.from);
  assert.equal(a.result, undefined);
  assert.deepEqual(book, saved);
});
test('shared cash remains nonnegative, sleeve P&L reconciles, stress and attribution stay isolated', async () => {
  const raw = await replay30([w], async () => data, { type: 'demo' });
  const snap = scan30(data, w);
  const report = analyse30(raw, snap);
  assert.equal(report.result.length, 12);
  for (const p of report.result) {
    const s = p.summary;
    near(s.net + s.core + s.rounding, s.final - 100000, 0.001);
    assert.ok(p.days.every((d) => d.grossPct <= 100));
    assert.equal(p.days.at(-1).grossPct, 0);
  }
  for (const a of report.changes) {
    const net = (xs) => xs.reduce((s, t) => s + t.pnl, 0);
    near(a.change, a.common + a.core + net(a.added) - net(a.removed), 0.04);
  }
  assert.ok(report.result.find((x) => x.id === 'SL').orders.length >= 2);
  report.label = '</script><img src=a>';
  assert.doesNotMatch(page30([report]), /<img src=a>/);
  raw.plans[0].runs[0].parts[0].core += 100;
  assert.throws(() => analyse30(raw, snap), /carry mismatch/);
});
