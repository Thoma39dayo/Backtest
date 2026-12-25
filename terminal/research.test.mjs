import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { indexMinutes } from './execution.mjs';
import { runPortfolio } from './portfolio.mjs';
import { relaxed, forward } from './research.mjs';

const d = getUsTradingDays('2025-01-02', '2025-06-30');
const cfg = { from: d[51], to: d[56], strategy: relaxed, costs: { slippagePct: 0 } };
const bar = (i, v) => ({ tradeDate: d[i], open: v, high: v, low: v, close: v, volume: 1000 });
const spy = d.map((_, i) => bar(i, 90 + 0.1 * i));
function stock() {
  const a = d.map((_, i) => bar(i, 100));
  for (let i = 0; i < 51; i++) {
    const v = i < 32 ? 70 : 99;
    a[i] = { ...bar(i, v), high: v + 3, low: v - 3 };
  }
  a[51] = { ...bar(51, 100), open: 99, high: 102, low: 98 };
  a[52] = { ...bar(52, 105), open: 100, high: 107, low: 99 };
  for (let i = 53; i < a.length; i++) a[i] = bar(i, 105);
  return a;
}
function minutes(highFirst = false, low = 99) {
  return Array.from({ length: 390 }, (_, i) => {
    const min = i + 570;
    const time = String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
    const open = i ? 105 : 100;
    const high = (highFirst ? i === 1 : i === 2) ? 107 : 105;
    const l = (highFirst ? i === 2 : i === 1) ? low : open;
    return { symbol: 'X', date: d[52], time, open, high, low: l, close: 105 };
  });
}
test('two tapes with identical OHLC resolve opposite trim/breakeven sequences', () => {
  const a = { X: stock() };
  const normal = runPortfolio(a, cfg),
    strict = runPortfolio(a, { ...cfg, strict: true });
  const high = runPortfolio(a, { ...cfg, minutes: indexMinutes(minutes(true), a) });
  const low = runPortfolio(a, { ...cfg, strict: true, minutes: indexMinutes(minutes(), a) });
  assert.equal(normal.execution.events[0].kind, 'trim_or_reversal');
  assert.equal(high.trades[0].fills[1].time, '09:32');
  assert.equal(low.trades[0].reason, 'end_of_data');
  assert.equal(high.execution.events[0].resolution, 'minute_resolved');
  assert.equal(high.summary.net, strict.summary.net);
  assert.equal(low.summary.net, normal.summary.net);
  assert.ok(normal.summary.net > strict.summary.net);
  assert.ok(high.accounting.reconciled);
});
test('a same-minute conflict remains unresolved', () => {
  const a = { X: stock() },
    t = minutes();
  t[1].high = 107;
  const r = runPortfolio(a, { ...cfg, minutes: indexMinutes(t, a) });
  assert.equal(r.execution.events[0].resolution, 'daily_rule');
  assert.equal(r.execution.events[0].time, '09:31');
});
test('both original stop and target can be reached, minute sequence overrides stop-first', () => {
  const a = { X: stock() };
  a.X[52].low = 97;
  const daily = runPortfolio(a, cfg);
  assert.equal(daily.execution.events[0].kind, 'stop_or_target');
  assert.equal(daily.trades[0].fills.length, 1);
  const minute = runPortfolio(a, { ...cfg, minutes: indexMinutes(minutes(true, 97), a) });
  assert.equal(minute.trades[0].fills.length, 2);
  assert.ok(minute.summary.net > daily.summary.net);
});
test('minute gaps, duplicates, mismatched adjustment basis and invalid OHLC fail closed', () => {
  const a = { X: stock() };
  const t = minutes();
  assert.throws(() => indexMinutes(t.slice(1), a), /Incomplete/);
  assert.throws(() => indexMinutes([...t, t[0]], a), /duplicate/);
  t[1].low = 95;
  assert.throws(() => indexMinutes(t, a), /mismatch/);
  t[1].low = 125;
  assert.throws(() => indexMinutes(t, a), /OHLC/);
});
test('multiple periods allow reentry, skip gaps, close on removal and honour zero cash settlements', () => {
  const a = { X: stock() },
    first = { from: d[51], to: d[52] },
    second = { from: d[55], to: d[56] };
  const run = (...ranges) => runPortfolio(a, { ...cfg, universe: { X: ranges } });
  const r = run(first, second);
  assert.equal(r.trades[0].reason, 'membership_end');
  assert.equal(r.diagnostics[0].ready, 4);
  const loss = run({ ...first, settlement: 0, knownTo: d[51] });
  assert.equal(loss.trades[0].reason, 'settlement');
  assert.ok(loss.summary.net < 0 && loss.accounting.reconciled);
  assert.throws(() => run(first, first), /overlapping/);
  assert.throws(() => run({ ...first, knownFrom: d[53] }), /late/);
  assert.throws(() => run({ ...first, settlement: 0 }), /membership/);
});
test('partial data cannot hide missing prices for an active historical member', () => {
  assert.throws(
    () =>
      runPortfolio(
        { X: stock().slice(52) },
        { ...cfg, partial: true, universe: { X: { from: d[51], to: d[55] } } },
      ),
    /missing session/,
  );
  assert.throws(
    () => runPortfolio({ X: stock() }, { ...cfg, universe: { LOST: { from: d[51], to: d[55] } } }),
    /Missing ticker/,
  );
});
test('RS ranks against all warmed members including non-signals and excludes future members', () => {
  const later = stock(),
    better = stock();
  better[51] = bar(51, 200);
  const a = { X: stock(), Y: better, SPY: spy, Z: later };
  const universe = {
    X: { from: cfg.from, to: cfg.to },
    Y: { from: cfg.from, to: cfg.to },
    Z: { from: d[53], to: cfg.to },
  };
  const run = () => runPortfolio(a, { ...cfg, universe, rs: true });
  const s = run().signals[0];
  assert.equal(s.rsRank, 2);
  assert.equal(s.rsSize, 2);
  assert.equal(s.status, 'rs');
  a.Y[52] = bar(52, 1);
  assert.deepEqual(run().signals[0], s);
  assert.throws(() => runPortfolio(a, { ...cfg, rs: true, relative: true }), /long-only/);
});
test('rolling tests use only preceding sessions and exclude incomplete tails', () => {
  const a = { X: stock(), SPY: spy, LATE: stock().slice(95) };
  const run = () => forward(a, { ...cfg, to: d[69], partial: true }, '8,5');
  const f = run();
  assert.equal(f.folds.length, 2);
  assert.equal(f.unused, 1);
  assert.equal(f.folds[0].fallback, true);
  assert.equal(f.folds[0].trainTo, d[58]);
  assert.equal(f.folds[0].from, d[59]);
  assert.equal(f.curve.length, 10);
  a.X[59] = bar(59, 500);
  assert.deepEqual(run().folds[0].scores, f.folds[0].scores);
  assert.throws(() => forward(a, cfg, '504,126'), /full train/);
});
test('research CLI exports a complete report, CSV audit and minute fill times', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'backtest-v23-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const prices = join(root, 'prices.json'),
    tape = join(root, 'minute.csv');
  const rows = Object.entries({ X: stock(), SPY: spy }).flatMap(([symbol, bars]) =>
    bars.map((b) => ({ ...b, symbol, date: b.tradeDate })),
  );
  writeFileSync(prices, JSON.stringify(rows));
  writeFileSync(
    tape,
    'symbol,date,time,open,high,low,close\n' +
      minutes(true)
        .map((x) => Object.values(x).join(','))
        .join('\n'),
  );
  execFileSync(process.execPath, [
    '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
    'terminal/cli.mjs',
    'research',
    '--input',
    prices,
    '--minutes',
    tape,
    '--from',
    cfg.from,
    '--to',
    d[69],
    '--walk',
    '8,5',
    '--output',
    root,
  ]);
  const path = join(
    root,
    readdirSync(root).find((s) => s.startsWith('research-')),
  );
  const load = (f) => readFileSync(join(path, f), 'utf8');
  const r = JSON.parse(load('result.json'));
  assert.equal(r.study.scenarios.length, 6);
  assert.equal(r.study.forward.folds.length, 2);
  assert.match(load('index.html'), /分鐘線已分辨/);
  assert.match(load('execution.csv'), /minute_resolved/);
  assert.match(load('forward.csv'), /baselinePct/);
  assert.match(load('comparison.csv'), /SPY EMA50/);
});
