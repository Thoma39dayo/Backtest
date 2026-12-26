import test from 'node:test';
import assert from 'node:assert/strict';
import { cases28, resilience28 } from './resilience28.mjs';
import { createBook } from './paper.mjs';
import { rolling, walk28 } from './walk28.mjs';
import { groupReview } from './cohort28.mjs';
import { track28 } from './track28.mjs';

test('exclusions refer to the original signal date, with a separate symbol-only scenario', () => {
  const signals = [2, 10, 5, 3, -9, -3, -2, -1].map((pnl, i) => ({
    symbol: 'AA' + i,
    signalDate: '2025-01-02',
    pnl,
  }));
  const [base, best, three, names, worst] = cases28(signals);
  assert.deepEqual(three.targets, ['AA1/2025-01-02', 'AA2/2025-01-02', 'AA3/2025-01-02']);
  assert.equal(base.exclude('AA1', '2025-01-02'), false);
  assert.ok(best.exclude('AA1', '2025-01-02'));
  assert.equal(best.exclude('AA1', '2025-01-03'), false);
  assert.ok(names.exclude('AA1', '2025-01-03'));
  assert.equal(names.exclude('AA4', '2025-01-02'), false);
  assert.equal(worst.targets.length, 3);
  assert.ok(worst.exclude('AA4', '2025-01-02'));
  assert.ok(cases28([]).every((x) => x.targets.length === 0));
});
test('stress reruns reconcile to the baseline and fail closed on audit differences', async () => {
  const b = await createBook({ mode: 'demo' }, '2025-12-31');
  const load = async () => ({ series: b.series, synthetic: true });
  const raw = await walk28(rolling(b.from, b.limit, 120, 60), load);
  const before = structuredClone(raw);
  const scenarios = await resilience28(raw, load);
  assert.deepEqual(raw, before);
  assert.equal(scenarios.length, 5);
  assert.equal(scenarios[0].delta, 0);
  for (const x of scenarios) {
    const { foregone, replacement, common } = x.changes;
    assert.ok(Math.abs(replacement - foregone + common - x.delta) < 0.005);
    assert.equal(x.summary.count, scenarios[0].summary.count + x.added - x.removed);
    assert.equal(x.equity.length, 120);
  }
  raw.folds[0].samples.B[0].curve[0].grossPct += 1;
  await assert.rejects(resilience28(raw, load), /Baseline replay diverged/);
  raw.folds[0].test.checksum = 'bad';
  await assert.rejects(resilience28(raw, load), /Price input changed/);
});
test('the daily ledger uses only the replay prefix and rejects mismatched sessions or balances', async () => {
  const b = { ...(await createBook({ mode: 'demo' }, '2025-12-31')), preset: 'trio' };
  const { tracking, portfolios } = groupReview(b);
  const longer = groupReview({ ...b, cursor: b.limit }).tracking;
  assert.deepEqual(tracking.days, longer.days.slice(0, tracking.days.length));
  assert.ok(tracking.rows.every((r) => r.date <= b.cursor));
  for (const id of ['A', 'B', 'C']) {
    const sum = tracking.days.reduce((s, d) => s + d[id].pnl, 0);
    assert.ok(Math.abs(sum + tracking.capital - portfolios[id].summary.finalEquity) < 0.005);
  }
  portfolios.B.curve[0].date = '2000-01-01';
  assert.throws(() => track28(portfolios), /session mismatch/);
  portfolios.B.curve[0].date = tracking.days[0].date;
  portfolios.C.summary.finalEquity += 1;
  assert.throws(() => track28(portfolios), /balance mismatch/);
});
test('a partially realised holding contributes its net P&L once, pending signals have no P&L', () => {
  const r = {
    capital: 100,
    mode: 'file',
    curve: [
      { date: '2025-01-02', equity: 100 },
      { date: '2025-01-03', equity: 106 },
    ],
    signals: [
      { symbol: 'X', date: '2025-01-02', status: 'filled', fillDate: '2025-01-03' },
      { symbol: 'Y', date: '2025-01-03', status: 'pending' },
    ],
    trades: [],
    paper: {
      pending: [{}],
      holdings: [{ symbol: 'X', signalDate: '2025-01-02', realized: 4, unrealized: 2 }],
    },
    summary: { finalEquity: 106 },
  };
  const t = track28({ A: r, B: r, C: { ...r, signals: [r.signals[0]] } });
  assert.equal(t.summaries.B.open, 6);
  assert.equal(t.days[1].B.entries, 1);
  assert.equal(t.rows[0].different, true);
  assert.equal(t.rows[0].A.pnl, undefined);
  assert.equal(t.rows[1].B.pnl, 6);
});

test('skip lists cannot change paper or ordinary portfolio orders', async () => {
  const { runPortfolio } = await import('./portfolio.mjs');
  for (const mode of [{ paper: true, validation28: true }, {}]) {
    assert.throws(
      () => runPortfolio({}, { ...mode, excludeEntry: () => true }),
      /offline validation only/,
    );
  }
});
