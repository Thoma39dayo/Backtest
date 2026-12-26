import test from 'node:test';
import assert from 'node:assert/strict';
import { annual29, run29, experiment29, analyse29, summarize29 } from './capital29.mjs';
import { createBook } from './paper.mjs';
import { runWindow, sample } from './walk28.mjs';
import { runPortfolio } from './portfolio.mjs';
import { capitalBook } from './job29.mjs';
import { page29 } from './report29.mjs';
const book = await createBook({ mode: 'demo' }, '2025-12-31');
const data = { series: book.series, synthetic: true };
const period = { from: book.from, to: book.cursor };
const policy = { expand: false, bullOnly: false, rate: 0 };
const base = run29(data, period, 100000, policy, 0.05);
const compare = (a, b, tol = 0.000001) => assert.ok(Math.abs(a - b) < tol, a + ' != ' + b);
test('B ledger reproduces V2.8.1 without touching regular orders', () => {
  const old = runWindow(data, period, 100000, 'dual', {}, 0.05);
  assert.deepEqual(sample(base), sample(old));
  assert.deepEqual(base.trades, old.trades);
  assert.equal(base.interest, 0);
  assert.equal(old.interest, undefined);
  assert.ok(base.trades.length);
});
test('overnight interest uses only uninvested capital, including weekend gaps', () => {
  const plus = run29(data, period, 100000, { ...policy, rate: 3 }, 0.05);
  assert.equal(plus.curve[0].interest, 0);
  let weekend = false,
    held = false;
  for (let i = 1; i < plus.curve.length; i++) {
    const d = plus.curve[i],
      prev = plus.curve[i - 1];
    const span = (Date.parse(d.date) - Date.parse(prev.date)) / 86400000;
    if (span === 3) weekend = true;
    if (prev.cash < prev.equity) held = true;
    compare(d.interest, (prev.cash * 0.03 * span) / 365, 0.00001);
  }
  assert.ok(weekend && held);
  compare(
    plus.summary.finalEquity,
    100000 + plus.interest + plus.trades.reduce((s, t) => s + t.pnl, 0),
    0.0051,
  );
});
test('new entries use the signal close, not the next SPY close or later data', () => {
  const config = { ...policy, expand: true, bullOnly: true };
  const first = run29(data, period, 100000, config, 0.05);
  const s = first.signals.find((t) => t.status === 'filled');
  assert.ok(s && s.capPct === 60 && s.state === 'bull');
  const alt = structuredClone(data);
  const spy = alt.series.SPY.find((d) => d.tradeDate === s.fillDate);
  spy.close *= 0.65;
  spy.low = spy.close;
  const second = run29(alt, period, 100000, config, 0.05);
  const at = (r) =>
    r.trades.filter((t) => t.entryDate === s.fillDate).map((t) => [t.symbol, t.quantity, t.entryPrice]);
  assert.deepEqual(at(first), at(second));
  assert.ok(
    first.signals
      .filter((t) => t.status === 'filled')
      .every((t) => t.state === 'bull' && t.capPct === 60),
  );
  assert.ok(base.signals.filter((t) => t.status === 'filled').every((t) => t.capPct === 35));
});
test('flat SPY blocks the bull-only branch and yields exactly the simulated cash account', async () => {
  const flat = structuredClone(data);
  for (const d of flat.series.SPY) Object.assign(d, { open: 100, high: 100, low: 100, close: 100 });
  const raw = await experiment29([period], async () => flat);
  const out = analyse29(raw).result.find((x) => x.id === 'G+');
  assert.ok(out.summary.filtered > 0);
  assert.equal(out.summary.count, 0);
  assert.equal(out.summary.returnPct, out.summary.cashOnly);
  assert.equal(out.summary.gap, 0);
  assert.equal(out.summary.net, 0);
});
test('each cost and rate carries its own capital and earns interest over the annual boundary once', async () => {
  const windows = annual29('2024-12-16', '2025-01-15');
  const raw = await experiment29(windows, async () => data);
  assert.equal(raw.plans.length, 8);
  for (const p of raw.plans)
    for (const run of p.runs) {
      const [first, next] = run.parts;
      assert.equal(first.metrics.finalEquity, next.initial);
      compare(next.curve[0].interest, (((next.initial * p.rate) / 100) * 2) / 365);
      const out = summarize29(run, raw.capital, p.rate);
      assert.equal(out.summary.cagr, null);
      assert.equal(out.summary.sharpe, null);
    }
  const part = raw.plans[1].runs[0].parts[1];
  part.interest += 42;
  assert.throws(() => analyse29(raw), /ledger mismatch/);
});
test('reject invalid rates, future carry, gaps and research flags on paper accounts', async () => {
  for (const rate of [Infinity, NaN, -3, 0, 11, '3'])
    await assert.rejects(
      experiment29([period], async () => data, { rate }),
      /年息/,
    );
  assert.throws(
    () => run29(data, period, 100000, { ...policy, previous: period.to }, 0.05),
    /carry date/,
  );
  assert.throws(
    () =>
      runPortfolio(book.series, {
        ...period,
        paper: true,
        strategy: { allowShort: false },
        lab: { rules: { regime: true } },
        variant: 'dual',
        validation28: true,
        capital29: policy,
      }),
    /offline capital/,
  );
  await assert.rejects(
    experiment29([{ from: period.to, to: period.to }], async () => data),
    /最少/,
  );
  await assert.rejects(
    experiment29(
      [
        { from: '2025-01-02', to: '2025-01-06' },
        { from: '2025-01-09', to: '2025-01-31' },
      ],
      async () => data,
    ),
    /連續/,
  );
});
test('dashboard uses the current cursor without mutating books, and offline JSON escapes markup', async () => {
  const original = structuredClone(book);
  const report = await capitalBook(book, 2.5);
  assert.deepEqual(book, original);
  assert.equal(report.audits.at(-1).last, book.cursor);
  assert.equal(report.rate, 2.5);
  assert.equal(report.type, 'demo');
  assert.equal(report.result.length, 8);
  assert.ok(report.result.every((x) => x.daily.length === report.days));
  report.label = '</script><img src=x>';
  assert.doesNotMatch(page29([report]), /<img src=x>/);
});
