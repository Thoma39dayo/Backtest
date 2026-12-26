import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyse28, metrics28, streaks, attribution } from './analysis28.mjs';
import { choose28, rolling, walk28 } from './walk28.mjs';
import { createBook } from './paper.mjs';
import { seed28, restore28 } from './cohort28.mjs';
import { start } from './dashboard.mjs';
import { page28 } from './report28.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

const date = '2025-12-31';
test('predeclared grid rejects sparse or flat optima and breaks ties near baseline', () => {
  const candidate = { count: 20, sharpe: 0.9, adrMin: 2.5, gainMin1m: 15 };
  assert.deepEqual(
    choose28([
      candidate,
      { ...candidate, sharpe: 5, count: 19 },
      { ...candidate, adrMin: 3, gainMin1m: 20 },
    ]),
    { adrMin: 3, gainMin1m: 20, fallback: false },
  );
  assert.equal(choose28([{ ...candidate, sharpe: null }]).fallback, true);
});
test('rolls only complete test periods, rejects overlap before loading prices', async () => {
  const folds = rolling('2025-01-01', date, 120, 60);
  assert.equal(folds.length, 2);
  assert.equal(folds[1].train.to, folds[0].test.to);
  assert.throws(() => rolling(date, date, 60, 20));
  folds[1].test.from = folds[0].test.to;
  await assert.rejects(
    walk28(folds, () => assert.fail()),
    /Overlapping/,
  );
});
test('no change to fitted parameters after future shock, and stress tests carry their own balances', async () => {
  const b = await createBook({ mode: 'demo' }, date);
  const folds = rolling(b.from, b.limit, 120, 60);
  const load = async () => ({ series: b.series, synthetic: true });
  const first = await walk28(folds, load);
  for (const bars of Object.values(b.series))
    for (const bar of bars) if (bar.tradeDate >= folds[0].test.from) bar.volume = 0;
  const changed = await walk28(folds.slice(0, 1), load);
  assert.deepEqual(changed.folds[0].train, first.folds[0].train);
  assert.notEqual(changed.folds[0].test.checksum, first.folds[0].test.checksum);
  for (const key of ['A', 'B', 'C', 'D'])
    for (const j of [0, 1]) {
      const s = first.folds[0].samples[key][j];
      assert.equal(first.folds[1].samples[key][j].initial, s.metrics.finalEquity);
      assert.equal(s.costs.slippagePct, j ? 0.1 : 0.05);
      assert.equal(s.curve.at(-1).grossPct, 0);
    }
  const out = analyse28(first, { paths: 60 });
  assert.deepEqual(out, analyse28(first, { paths: 60 }));
  assert.ok(out.result.B.simulation.maxDDPct.every(Number.isFinite));
  assert.equal(out.result.B.summary.days, 120);
  assert.equal(out.result.B.gates.length, 6);
  assert.match(page28([out]), /showValidation/);
});
test('continuous drawdown, lagged exposure proxy, trade grouping and drift rejection', () => {
  const part = (initial, day, equity, spy, grossPct) => ({
    initial,
    metrics: { finalEquity: equity, costs: 0 },
    accounting: { reconciled: true },
    trades: [{ pnl: equity - initial, setup: 'breakout', r: 1 }],
    curve: [{ date: day, equity, spy, grossPct, state: 'range' }],
  });
  const xs = [part(100, '2025-03-03', 110, 100, 25), part(110, '2025-03-04', 99, 120, 0)];
  const r = metrics28(xs, 100);
  assert.equal(r.summary.matched, 5);
  assert.equal(r.summary.dd, 10);
  assert.equal(r.summary.flat, 1);
  assert.equal(r.summary.returnPct, -1);
  assert.equal(attribution(r.trades, 'setup')[0].pnl, -1);
  assert.deepEqual(streaks([], 20), [0, 0, 0]);
  assert.deepEqual(streaks([{ pnl: -1 }, { pnl: -2 }], 20), [2, 2, 2]);
  xs[1].trades[0].pnl++;
  assert.throws(() => metrics28(xs, 100), /Unreconciled/);
});
test('ABC seed rejects corruption, future dates or a partial set', async () => {
  const seed = seed28([{ dataSource: 'yahoo', adjustmentMethod: 'total_return' }], date);
  await assert.rejects(restore28(JSON.stringify({ ...seed, capital: 1 }), date), /起始檔/);
  await assert.rejects(restore28(JSON.stringify(seed), '2025-12-30'), /起始檔/);
  await assert.rejects(restore28(JSON.stringify(seed), date));
});
test('same price stream and independent ledgers for A/B/C, stale or failed refresh rolls back the entire set', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'trio28-'));
  const days = getUsTradingDays('2025-01-02', date);
  let calls = 0,
    clock = days[60],
    fail = false;
  const fetchData = async (symbols, from, to) => {
    calls++;
    const series = {};
    for (const sym of symbols)
      series[sym] = days
        .filter((d) => d <= to)
        .map((tradeDate, i) => {
          const close = sym === 'SPY' ? 100 + i * 0.1 : i < 60 ? 100 : 110;
          return {
            tradeDate,
            open: close,
            high: close + 2,
            low: close - 2,
            close,
            volume: i === 60 ? 200 : 100,
          };
        });
    if (fail) series.SPY.pop();
    return { series, metadata: {} };
  };
  const { server, url } = await start({ folder, port: 0, clock: () => clock, fetchData });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });
  const api = (body) =>
    fetch(url + '/api', {
      method: 'POST',
      headers: { Origin: url, 'Content-Type': 'application/json', 'X-Paper': '2.6' },
      body: JSON.stringify(body),
    });
  const base = await (
    await api({ action: 'create', mode: 'yahoo', tickers: 'X', preset: 'trio' })
  ).json();
  const { id, rev } = base;
  assert.equal(calls, 1);
  assert.equal(base.portfolios.A.paper.pending.length, 0);
  assert.equal(base.portfolios.B.paper.pending.length, 1);
  clock = days[61];
  const action = { id, rev, action: 'refresh' };
  const next = await (await api(action)).json();
  assert.equal(calls, 2);
  assert.equal(next.portfolios.A.paper.holdings.length, 0);
  assert.equal(next.portfolios.B.trades[0].reason, 'stop_loss');
  assert.equal(next.portfolios.B.trades[0].entryDate, days[61]);
  assert.equal(base.tracking.rows[0].B.status, 'pending');
  assert.equal(next.tracking.days[1].B.entries, 1);
  assert.equal(next.tracking.days[1].B.exits, 1);
  assert.equal(next.tracking.rows.find((x) => x.date === days[60]).B.status, 'filled');
  assert.ok(next.portfolios.B.summary.finalEquity < next.portfolios.A.summary.finalEquity);
  assert.deepEqual(next.portfolios.A.audit.sources, next.portfolios.C.audit.sources);
  assert.equal((await api(action)).status, 409);
  clock = days[62];
  fail = true;
  assert.equal((await api({ ...action, rev: next.rev })).status, 400);
  const saved = await (await api({ id, action: 'read' })).json();
  assert.deepEqual(saved.portfolios, next.portfolios);
  assert.equal(saved.rev, next.rev);
});
