import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { setup, breakout, participation } from './strategies27.mjs';
import { createBook, review, change } from './paper.mjs';
import { select27, compareBook, windows } from './compare27.mjs';
import { watch } from './watch27.mjs';

const time = '2025-12-31';
const dates = getUsTradingDays('2025-01-02', time);
const signalDate = dates[55];
function data(n = 4) {
  const rows = [];
  for (const s of ['SPY', ...Array.from({ length: n }, (_, j) => 'T' + j)])
    for (const [i, date] of dates.entries()) {
      const close =
        s === 'SPY' ? 100 + i / 10 : s === 'T0' ? (i < 55 ? 100 : i === 55 ? 108 : 107) : 100 - i * 0.1;
      rows.push({
        date,
        symbol: s,
        open: close,
        high: close + 2,
        low: close - 2,
        close,
        volume: i === 55 ? 120 : 100,
      });
    }
  return {
    mode: 'replay',
    filename: 'bars.json',
    text: JSON.stringify(rows),
    from: signalDate,
    cursor: signalDate,
    preset: 'breakout',
  };
}
test('strict prior highs and previous volume only, overlap enters once', () => {
  const src = {
    slice: Array.from({ length: 21 }, () => ({ high: 103, close: 100, volume: 100, low: 97 })),
    scan: { emaSlow: Array(21).fill(95) },
  };
  const x = { stages: { adr: true }, signal: { direction: 'LONG', stopPrice: 102 } },
    params = { stopPctMin: 1, stopPctMax: 4 };
  const bar = src.slice.at(-1);
  Object.assign(bar, { high: 110, close: 103, volume: 120 });
  assert.equal(breakout(src, 20, x, params).status, 'channel');
  bar.close = 105;
  bar.volume = 119;
  assert.equal(breakout(src, 20, x, params).status, 'volume');
  bar.volume = 120;
  assert.equal(breakout(src, 20, x, params).signal.stopPrice, 100.8);
  assert.equal(setup(src, 20, x, params, 'dual').signal, x.signal);
  assert.equal(setup(src, 20, x, params, 'breakout').kind, 'breakout');
});
test('breadth excludes inactive and unwarmed names, ties to EMA are below', () => {
  const samples = new Map(
    ['A', 'B', 'C', 'D'].map((s, j) => [
      s,
      {
        slice: [{ close: 99 }, { close: j ? 100 : 102 }],
        idx: new Map([['date', j === 2 ? 0 : 1]]),
        active: new Set(j === 3 ? [] : ['date']),
        scan: { emaSlow: [100, 100] },
      },
    ]),
  );
  assert.deepEqual(
    participation(
      samples,
      [...samples.keys()].map((symbol) => ({ symbol })),
      'date',
      1,
    ),
    { above: 1, ready: 2, pct: 50 },
  );
});
test('breakouts can qualify below pullback momentum, wait for next open, and obey breadth gate', async () => {
  const b = await createBook(data(), time);
  const r = review(b);
  assert.equal(r.paper.pending.length, 1);
  assert.equal(r.paper.pending[0].rsRank, 1);
  assert.equal(r.paper.pending[0].priorHigh, 102);
  assert.equal(r.paper.holdings.length, 0);
  assert.equal(r.paper.breadth.pct, 25);
  assert.equal(review(await change(b, { action: 'step', days: 1 })).signals[0].fillDate, dates[56]);
  const filtered = review(await createBook({ ...data(), preset: 'breadth' }, time));
  assert.equal(filtered.signals[0].status, 'breadth');
  assert.equal(filtered.paper.pending.length, 0);
  const exactly = review(await createBook({ ...data(2), preset: 'breadth' }, time));
  assert.equal(exactly.paper.pending.length, 1);
});
test('500 tradable symbols excluding SPY, rejects 501', async () => {
  const build = (n) => ({
    mode: 'yahoo',
    tickers: Array.from({ length: n }, (_, i) => 'S' + i).join(','),
  });
  const provider = async (symbols) => ({
    series: Object.fromEntries(
      symbols.map((s) => [
        s,
        dates
          .slice(-60)
          .map((tradeDate, i) => ({
            tradeDate,
            open: 50 + i,
            close: 50 + i,
            high: 51 + i,
            low: 49 + i,
            volume: 1000,
          })),
      ]),
    ),
    metadata: {},
  });
  const r = review(await createBook(build(500), time, provider));
  assert.equal(r.paper.breadth.ready, 500);
  assert.equal(new Set(r.paper.scanner.map((x) => x.rsRank)).size, 500);
  await assert.rejects(createBook(build(501), time, provider), /500/);
});
test('holdout isolated from training and future bars past the replay cursor', async () => {
  const b = await createBook({ mode: 'demo' }, time);
  const a = compareBook(b);
  assert.ok(a.train.to < a.test.from);
  assert.equal(a.test.to, b.cursor);
  for (const bar of b.series['DEMO-A']) if (bar.tradeDate > b.cursor) bar.close *= 5;
  assert.deepEqual(compareBook(b), a);
  for (const bar of b.series['DEMO-A']) if (bar.tradeDate >= a.test.from) bar.volume = 0;
  const c = compareBook(b);
  assert.deepEqual(c.train, a.train);
  assert.equal(c.choice, a.choice);
  assert.notDeepEqual(c.test.audit.sources, a.test.audit.sources);
  assert.ok(
    Object.values(c.test.results).every((v) => v.reconciled && v.count === v.pullbacks + v.breakouts),
  );
  assert.throws(() => windows(dates[0], dates[28]), /20/);
  assert.equal(
    select27({ results: { a: { count: 9, sharpe: 99 }, b: { count: 10, sharpe: 0.1 } } }).choice,
    'b',
  );
  assert.equal(select27({ results: { a: { count: 4, sharpe: 0 } } }).fallback, true);
});
test('watchlist uses a fixed order, records unavailable symbols and reuses validated cache', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'watch-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  let attempts = 0;
  const fetchData = async ([symbol]) => {
    if (++attempts === 3) throw Error('missing');
    return {
      rows: dates
        .slice(-70)
        .map((date) => ({ symbol, date, open: 50, high: 51, low: 49, close: 50, volume: 50 })),
    };
  };
  const cfg = { folder, date: time, limit: 2, fetchData, delay: 0, log: () => {} };
  const a = await watch(cfg);
  assert.equal(a.excluded.length, 1);
  assert.deepEqual(a.accepted.slice(0, 2), ['SPY', 'QQQ']);
  const b = await watch({
    ...cfg,
    fetchData: async () => {
      throw Error('missing');
    },
  });
  assert.deepEqual(a.accepted, b.accepted);
});
