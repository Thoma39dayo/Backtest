import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBook, change, completed, review } from './paper.mjs';
import { start } from './dashboard.mjs';
import { demo, decode } from './data.mjs';

const now = '2025-12-31';
const sample = () => createBook({ mode: 'demo' }, now);
function bars(to, drop = '') {
  const rows = demo()['DEMO-A'].filter((x) => x.tradeDate <= to);
  return {
    filename: 'prices.json',
    text: JSON.stringify(
      rows.flatMap((x, i) => {
        const close = 100 + i;
        return [
          {
            symbol: 'SPY',
            tradeDate: x.tradeDate,
            open: close,
            high: close + 1,
            low: close - 1,
            close,
            volume: 300,
          },
          ...(drop === x.tradeDate ? [] : [{ ...x, symbol: 'AAA' }]),
        ];
      }),
    ),
  };
}
test('completed US sessions use New York clock, DST, holidays and weekends', () => {
  for (const [t, d] of [
    ['2025-11-10T21:14Z', '2025-11-07'],
    ['2025-11-10T21:15Z', '2025-11-10'],
    ['2025-07-07T20:15Z', '2025-07-07'],
    ['2025-07-06T22:00Z', '2025-07-03'],
    ['2025-01-09T22:00Z', '2025-01-08'],
  ])
    assert.equal(completed(new Date(t)), d);
});
test('signals stay pending on Friday, positions marked at Monday close survive end of data', async () => {
  const b = await sample(),
    first = review(b);
  assert.deepEqual(
    first.paper.pending.map((x) => x.rank),
    [1, 2, 3, 4],
  );
  assert.equal(first.paper.holdings.length, 0);
  const next = review(await change(b, { action: 'step', days: 1 }));
  assert.equal(next.last, '2025-11-10');
  assert.ok(next.paper.holdings.length > 0);
  assert.equal(
    next.trades.some((x) => x.reason === 'end_of_data'),
    false,
  );
  for (const h of next.paper.holdings) {
    assert.equal(h.entryDate, next.last);
    assert.equal(h.signalDate, b.cursor);
    assert.equal(h.entryPrice, b.series[h.symbol].find((x) => x.tradeDate === next.last).open * 1.0005);
    assert.equal(h.risk, Math.max(0, h.close - h.stop) * h.remaining);
  }
  assert.ok(Math.abs(next.paper.cash + next.paper.gross - next.summary.finalEquity) < 0.011);
  assert.ok(
    Math.abs(next.capital + next.paper.unrealized + next.paper.realized - next.summary.finalEquity) <
      0.011,
  );
  assert.ok(next.curve.at(-1).grossPct <= 35);
  assert.deepEqual(review(b), first);
});
test('later prices have no effect on decisions, marks, rankings or audit fingerprints', async () => {
  const b = await sample(),
    before = review(b);
  for (const bars of Object.values(b.series))
    for (const bar of bars) if (bar.tradeDate > b.cursor) bar.close *= 10;
  assert.deepEqual(review(b), before);
});
test('partial exit is recognized once and cannot rewrite a prior mark', async () => {
  let book = await sample();
  const prefix = review(book).curve;
  let trimmed = false;
  for (let i = 0; i < 14; i++) {
    book = await change(book, { action: 'step', days: 1 });
    const r = review(book);
    assert.deepEqual(r.curve.slice(0, prefix.length), prefix);
    for (const p of r.paper.holdings)
      if (p.fills.length) {
        trimmed = true;
        assert.equal(p.fills.length, 1);
        assert.equal(p.fills[0].reason, 'trim');
        assert.ok(Math.abs(p.realized - (p.fills[0].price - p.entryPrice) * p.fills[0].qty) < 0.001);
        assert.equal(p.stop, p.entryPrice);
      }
  }
  assert.ok(trimmed);
});
test('file forward mode starts flat, refuses stale data, never trades twice', async () => {
  const d = '2025-11-07',
    a = { mode: 'file', ...bars(d) };
  await assert.rejects(createBook(a, now), /缺少/);
  const b = await createBook(a, d);
  const r = review(b);
  assert.equal(r.curve.length, 1);
  assert.equal(r.summary.sharpe, null);
  assert.equal(r.benchmarks.SPY, 0);
  assert.equal(r.benchmarks.QQQ, null);
  assert.equal(r.paper.pending.length, 1);
  const up = { action: 'refresh', ...bars('2025-11-10') };
  const c = await change(b, up, '2025-11-10');
  assert.equal(review(c).paper.holdings.length, 1);
  assert.equal(await change(c, up, '2025-11-10'), c);
  const corrupt = { ...up, text: up.text.replace('"volume":300', '"volume":200') };
  await assert.rejects(change(b, corrupt, '2025-11-10'), /歷史報價/);
  assert.throws(() => reviewGap(), /missing session/);
  function reviewGap() {
    const copy = structuredClone(c);
    copy.series.AAA.pop();
    review(copy);
  }
  const gap = await change(b, { action: 'refresh', ...bars('2025-11-11', '2025-11-10') }, '2025-11-11');
  assert.throws(() => review(gap), /missing session/);
  await assert.rejects(change(b, { action: 'step', days: 1 }), /不支援/);
});
test('Yahoo auto-adds SPY and propagates a provider failure without synthetic fills', async () => {
  const d = '2025-11-07';
  const b = await createBook({ mode: 'yahoo', tickers: 'aaa' }, d, async (symbols) => {
    assert.deepEqual(symbols, ['AAA', 'SPY']);
    const src = bars(d);
    return decode(src.text, src.filename);
  });
  await assert.rejects(
    change(b, { action: 'refresh' }, now, async () => {
      throw Error('provider unavailable');
    }),
    /provider unavailable/,
  );
  assert.equal(review(b).last, d);
});
test('local server enforces origin, rejects stale revisions, persists notes across restarts and rolls back gaps', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'paper-'));
  let date = '2025-11-07';
  const boot = () => start({ folder, port: 0, clock: () => date });
  let app = await boot();
  const stop = () => new Promise((resolve) => app.server.close(resolve));
  t.after(async () => {
    await stop();
    rmSync(folder, { recursive: true, force: true });
  });
  const api = (body, origin = app.url) =>
    fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-paper': '2.6' },
      body: JSON.stringify(body),
    });
  assert.equal((await api({ action: 'read' }, 'https://example.org')).status, 403);
  const { id, rev } = await (await api({ action: 'create', mode: 'file', ...bars(date) })).json();
  assert.equal(rev, 1);
  const note = { id, rev, action: 'note', note: 'entry' };
  assert.equal((await api(note)).status, 200);
  assert.equal((await api(note)).status, 409);
  date = '2025-11-11';
  assert.equal((await api({ id, rev: 2, action: 'refresh', ...bars(date, '2025-11-10') })).status, 400);
  await stop();
  app = await boot();
  const state = await (await api({ id, action: 'read' })).json();
  assert.equal(state.rev, 2);
  assert.equal(state.last, '2025-11-07');
  assert.equal(state.notes[0].text, 'entry');
  assert.equal(state.series, undefined);
});
