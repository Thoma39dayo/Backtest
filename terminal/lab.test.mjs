import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { marketState, decide, features, industryReturns, industries } from './features.mjs';
import { validateLabels, yearly } from './lab.mjs';
import { simulate } from './bootstrap.mjs';
import { localPath, opener } from './platform.mjs';
import { runPortfolio } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
const days = getUsTradingDays('2025-01-02', '2025-05-01');
const bar = (i, p) => ({ tradeDate: days[i], open: p, high: p, low: p, close: p, volume: 1000 });
function fixture() {
  const X = days.map((_, i) => bar(i, i < 32 ? 70 : i < 51 ? 99 : 100));
  for (const b of X) {
    b.high += 3;
    b.low -= 3;
  }
  X[51] = { ...bar(51, 100), high: 102, low: 98, open: 99, volume: 1200 };
  X[52] = bar(52, 100);
  const SPY = days.map((_, i) => bar(i, 100));
  const returns = new Map(
    days.map((d, i) => [d, industries.map((_, j) => (j ? 0 : i ? X[i].close / X[i - 1].close - 1 : 0))]),
  );
  return { X, SPY, returns };
}
const opts = { from: days[51], to: days[74], strategy: relaxed, costs: { slippagePct: 0 } };
const feed = (dayList) =>
  [
    'Average Value Weighted Returns -- Daily',
    ',' + industries.join(','),
    ...dayList.map((d) => d.replaceAll('-', '') + ',' + industries.map(() => 1).join(',')),
    '',
    'Equal weighted',
  ].join('\n');
test('reader selects daily value weighted percentages and rejects duplicates, omissions and sentinels', () => {
  assert.equal(industryReturns(feed(days), days).get(days[0])[0], 0.01);
  for (const bad of [
    feed(days.slice(1)),
    feed([...days, days[0]]),
    feed(days).replace(',1,', ',-99.99,'),
  ])
    assert.throws(() => industryReturns(bad, days));
});
test('sector proxy uses T-1 history and relative volume excludes the current day', () => {
  const { X, SPY, returns } = fixture(),
    spy = { slice: SPY, scan: { emaSlow: SPY.map(() => 100) } };
  const get = () => features({ slice: X }, 51, spy, 51, returns);
  const f = get();
  assert.equal(f.rvol, 1.2);
  assert.equal(f.sector, 'NoDur');
  assert.ok(f.rho > 0.999);
  X[52].close = 999;
  returns.get(days[52])[1] = 2;
  assert.deepEqual(get(), f);
  returns.get(days[51])[0] = -0.5;
  assert.equal(get().rho, f.rho);
  assert.ok(get().sectorExcess < 0);
  assert.equal(features({ slice: X }, 51, spy, 51, returns, 'Money').sector, 'Money');
  assert.equal(features({ slice: X }, 51, spy, 51, returns, null).sector, null);
});
test('dated labels reject future announcements and conflicting intervals', () => {
  const rec = { from: days[4], to: days[9], knownFrom: days[3], sector: 'Money' };
  assert.ok(validateLabels({ X: [rec] }));
  for (const bad of [[rec, rec], [{ ...rec, knownFrom: days[6] }], [{ ...rec, sector: 'missing' }]])
    assert.throws(() => validateLabels({ X: bad }));
});
test('market slope confirms regimes, range halves risk, dynamic sizing never increases risk', () => {
  assert.equal(marketState(101, 100, 99), 'bull');
  assert.equal(marketState(98, 99, 100), 'bear');
  assert.equal(marketState(101, 100, 101), 'range');
  const f = { state: 'range', sigmaPct: 6, rvol: 1.2, sectorExcess: 1 };
  assert.deepEqual(decide(f, { dynamic: true, regime: true, volume: true, sector: true }), {
    riskScale: 0.25,
    reject: null,
  });
  assert.equal(decide({ ...f, sigmaPct: 0 }, { dynamic: true }).riskScale, 1);
  assert.equal(decide({ ...f, state: 'bear' }, { regime: true }).reject, 'bear');
  assert.equal(decide({ ...f, rvol: null }, { volume: true }).reject, 'volume');
  assert.equal(decide({ ...f, sectorExcess: null }, { sector: true }).reject, 'sector');
});
test('entry sizing uses signal-day state, identical baseline trades, no tomorrow data', () => {
  const { X, SPY, returns } = fixture();
  const run = (rules) => runPortfolio({ X, SPY }, { ...opts, lab: { rules, returns } });
  const plain = runPortfolio({ X, SPY }, opts);
  assert.deepEqual(run({}).trades, plain.trades);
  const t = run({ regime: true }).trades[0];
  assert.equal(t.entryDate, days[52]);
  assert.equal(t.quantity, plain.trades[0].quantity / 2);
  SPY[52].close = 1;
  assert.deepEqual(run({ regime: true }).trades[0], t);
  X[51].volume = 1199;
  assert.equal(run({ volume: true }).signals[0].status, 'volume');
});
test('bootstrap deterministic, supports cash and constant losses, rejects unsafe dimensions', () => {
  const curve = days.map((date, i) => ({ date, equity: i % 2 ? 98 : 100 }));
  const opts = { paths: 100, block: 4, seed: 41 };
  assert.deepEqual(simulate(curve, 100, opts), simulate(curve, 100, opts));
  const cash = simulate(
    curve.map(() => ({ equity: 100 })),
    100,
    opts,
  );
  assert.deepEqual(cash.maxDDPct, [0, 0, 0]);
  assert.equal(cash.lossPct, 0);
  const falling = simulate(
    Array.from({ length: 20 }, (_, i) => ({ equity: 100 * 0.98 ** (i + 1) })),
    100,
    opts,
  );
  assert.equal(falling.dd20Pct, 100);
  assert.equal(falling.losingDays[2], 20);
  assert.throws(() => simulate(curve, 100, { block: 0 }));
  assert.throws(() => simulate(curve, 100, { seed: 0 }));
});
test('annual returns retain the last year-end mark', () => {
  const x = yearly(
    [
      { date: '2023-12-29', equity: 120 },
      { date: '2024-01-02', equity: 108 },
    ],
    100,
  );
  assert.equal(x[2023].pct, 20);
  assert.equal(x[2024].pct, -10);
});
test('launch commands and drag-and-drop paths are platform-specific', () => {
  assert.equal(localPath('"C:\\My files\\prices(1).json"', 'win32'), 'C:\\My files\\prices(1).json');
  assert.equal(localPath('/tmp/My\\ files/file\\(1\\)', 'darwin'), '/tmp/My files/file(1)');
  assert.equal(opener('win32'), 'explorer.exe');
  assert.equal(opener('darwin'), 'open');
});
test('signals CLI runs paired stress tests and saves standalone report and audit', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'signals-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { X, SPY } = fixture(),
    input = join(root, 'prices.json'),
    industry = join(root, 'industries.csv');
  writeFileSync(industry, feed(days));
  writeFileSync(
    input,
    JSON.stringify(
      Object.entries({ X, SPY }).flatMap(([symbol, rows]) =>
        rows.map((r) => ({ ...r, date: r.tradeDate, symbol, adjustedClose: r.close })),
      ),
    ),
  );
  execFileSync(process.execPath, [
    '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
    'terminal/cli.mjs',
    'signals',
    '--input',
    input,
    '--industry',
    industry,
    '--from',
    opts.from,
    '--to',
    opts.to,
    '--paths',
    '50',
    '--output',
    root,
  ]);
  const dir = join(
    root,
    readdirSync(root).find((s) => s.startsWith('signals-')),
  );
  const read = (file) => readFileSync(join(dir, file), 'utf8');
  const r = JSON.parse(read('result.json')).sets.core.runs;
  assert.equal(Object.keys(r).length, 14);
  assert.equal(r.stressSector.mc.paths, 50);
  assert.ok(r.base.accounting.reconciled);
  assert.match(read('signals.csv'), /riskScale/);
  assert.match(read('monte_carlo.csv'), /ddP95/);
  assert.match(read('index.html'), /Monte Carlo/);
});
