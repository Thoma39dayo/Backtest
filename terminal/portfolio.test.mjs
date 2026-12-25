import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { runBacktest } from '../server/modules/backtest/backtest-engine.ts';
import { defaults, runPortfolio } from './portfolio.mjs';
import { decode, demo, download, normalize, strategyConfig } from './data.mjs';
import { report } from './report.mjs';

const dates = getUsTradingDays('2025-01-02', '2025-06-30');
const cfg = { from: dates[51], to: dates[54], costs: { slippagePct: 0 } };
const flat = (i, v) => ({ tradeDate: dates[i], open: v, high: v, low: v, close: v, volume: 100000 });
function bars(sign = 1, prior = sign === 1 ? 70 : 150) {
  return Array.from({ length: 55 }, (_, i) => {
    if (i < 51) {
      const p = i < 32 ? prior : 100 - sign;
      return { ...flat(i, p), high: p + 3, low: p - 3 };
    }
    if (i === 51) return { ...flat(i, 100), open: 100 - sign, high: 102, low: 98 };
    if (i === 53) return { ...flat(i, 100), open: 100 + 7 * sign, high: 108, low: 92 };
    return flat(i, 100);
  });
}
for (const sign of [1, -1]) {
  test('matches V2.1 on a lone position through gap trim, sign ' + sign, () => {
    const series = bars(sign);
    const costs = {
      slippagePct: 0.05,
      spreadPct: 0.03,
      commissionPct: 0.02,
      commissionPerOrder: 0.5,
      borrowRateAnnualPct: 4,
    };
    const original = runBacktest(series, defaults, 100000, {
      tradeStartDate: cfg.from,
      tradeEndDate: cfg.to,
      costs,
    });
    const r = runPortfolio({ X: series }, { ...cfg, costs });
    assert.equal(r.trades.length, 1);
    assert.equal(r.trades[0].signalDate, dates[51]);
    assert.equal(r.trades[0].entryDate, dates[52]);
    assert.equal(r.trades[0].fills[0].reason, 'trim');
    assert.equal(r.trades[0].fills[1].reason, 'stop_loss');
    assert.equal(r.summary.finalEquity, original.finalEquity);
    assert.deepEqual(
      r.curve.map((x) => x.equity),
      original.equityCurve.map((x) => x.equity),
    );
  });
}
test('shares one account, caps allocation, breaks ties deterministically', () => {
  const r = runPortfolio({ Z: bars(), B: bars(), C: bars(), A: bars() }, cfg);
  assert.deepEqual(
    r.trades.map((t) => [t.symbol, Math.round(t.quantity)]),
    [
      ['A', 250],
      ['B', 100],
    ],
  );
  assert.equal(r.curve[1].grossPct, 35);
  assert.equal(r.summary.finalEquity, 100367.5);
  assert.equal(r.signals.filter((s) => s.status === 'exposure').length, 2);
  assert.ok(r.accounting.reconciled);
});
test('ranks on signal day, unaffected by later prices', () => {
  const a = bars(),
    b = bars(1, 60);
  const x = runPortfolio({ A: a, B: b }, { ...cfg, slots: 1 });
  assert.equal(x.trades[0].symbol, 'B');
  b[53] = flat(53, 55);
  const y = runPortfolio({ B: b, A: a }, { ...cfg, slots: 1 });
  assert.deepEqual(x.signals, y.signals);
  assert.deepEqual(x.curve.slice(0, 2), y.curve.slice(0, 2));
  assert.notEqual(x.summary.net, y.summary.net);
});
test('invalid opening quote does not reserve a slot', () => {
  const a = bars(1, 60);
  a[52] = flat(52, 98);
  const r = runPortfolio({ A: a, B: bars() }, { ...cfg, slots: 1 });
  assert.equal(r.signals[0].status, 'invalid_gap');
  assert.equal(r.trades[0].symbol, 'B');
});
test('diagnoses filters, no undefined values masquerading as zero', () => {
  const r = runPortfolio({ X: dates.slice(0, 55).map((_, i) => flat(i, 99)) }, cfg);
  assert.equal(r.diagnostics[0].ready, 4);
  assert.equal(r.diagnostics[0].adr, 0);
  assert.equal(r.summary.profitFactor, null);
  assert.equal(r.summary.sharpe, null);
  assert.equal(r.summary.winRate, null);
});
test('requires prehistory, flags partial histories, rejects interior gaps', () => {
  assert.throws(() => runPortfolio({ A: bars().slice(1) }, cfg), /warm-up/);
  const r = runPortfolio({ A: bars().slice(1) }, { ...cfg, partial: true });
  assert.equal(r.summary.count, 0);
  assert.equal(r.diagnostics[0].ready, 3);
  assert.throws(
    () => runPortfolio({ A: bars().filter((_, i) => i !== 52) }, { ...cfg, partial: true }),
    /missing/,
  );
});
test('exact benchmark endpoints and optional SPY regime', () => {
  const spy = dates.slice(0, 55).map((_, i) => flat(i, 200 - i));
  const r = runPortfolio({ A: bars(), SPY: spy, QQQ: spy.slice(0, -1) }, { ...cfg, market: true });
  assert.equal(r.benchmarks.QQQ, null);
  assert.equal(r.benchmarks.SPY, -2.01);
  assert.equal(r.signals[0].status, 'market');
  assert.equal(r.summary.count, 0);
});
test('membership dates limit signals and close holdings', () => {
  const r = runPortfolio(
    { A: bars(), B: bars() },
    { ...cfg, universe: { A: { from: dates[51], to: dates[52] }, B: { from: dates[52], to: cfg.to } } },
  );
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].reason, 'membership_end');
  assert.equal(r.trades[0].exitDate, dates[52]);
});
test('no next-session entry on final close', () => {
  const r = runPortfolio({ A: bars() }, { ...cfg, from: dates[50], to: dates[51], partial: true });
  assert.equal(r.signals[0].status, 'no_next_session');
  assert.equal(r.summary.count, 0);
});
test('CSV handles adjusted OHLC, rejects duplicates, mixed bases and synthetic inputs', () => {
  const s = 'Date,Open,High,Low,Close,Adj Close,Volume\r\n"2025-01-02",100,101,99,100,50,100';
  assert.equal(decode(s, 'MU.csv').series.MU[0].high, 50.5);
  const row = { ...flat(1, 100), symbol: 'X' };
  assert.throws(() => normalize([row, row]), /duplicate/);
  assert.throws(() => normalize([row, { ...row, tradeDate: dates[2], adjustedClose: 98 }]), /mixed/);
  assert.throws(() => normalize([{ ...row, symbol: 'DEMO' }]), /synthetic/);
  assert.throws(() => normalize([{ ...row, low: 110 }]), /OHLCV/);
  assert.throws(() => normalize([{ ...row, adjustment_method: 'total_return' }]), /adjusted/);
});
test('Yahoo adapter uses adjustment and requests warm-up, failures never substitute demo', async () => {
  const fake = async (url) => {
    assert.ok(
      Number(new URL(url).searchParams.get('period1')) < Date.parse(cfg.from) / 1000 - 51 * 86400,
    );
    return {
      ok: true,
      json: async () => ({
        chart: {
          result: [
            {
              meta: { currency: 'USD', symbol: 'A', exchangeTimezoneName: 'America/New_York' },
              timestamp: [Date.parse(cfg.from) / 1000],
              indicators: {
                quote: [{ open: [100], high: [101], low: [99], close: [100], volume: [10] }],
                adjclose: [{ adjclose: [90] }],
              },
            },
          ],
        },
      }),
    };
  };
  assert.equal((await download(['A'], cfg.from, cfg.to, 51, fake)).series.A[0].close, 90);
  await assert.rejects(
    download(['A'], cfg.from, cfg.to, 51, async () => ({ ok: false, status: 429 })),
    /HTTP 429/,
  );
});
test('strategy snapshot import, demo labelling and escaped local output', () => {
  const config = strategyConfig({
    params_snapshot: { ema_fast: 9, allow_short: false },
    strategyVersion: '1.2',
  });
  assert.deepEqual(config.strategy, { emaFast: 9, allowShort: false });
  const r = runPortfolio(demo(), { synthetic: true, from: '2025-01-01', to: '2025-12-31' });
  r.warnings.push('<script>oops</script>');
  assert.match(report(r), /Synthetic Data/);
  assert.doesNotMatch(report(r), /<script>/);
});
test('CLI preserves history and writes independent reports, walk and split runs', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'backtest-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const run = (...args) =>
    execFileSync(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'terminal/cli.mjs', ...args, '--output', root],
      { stdio: 'pipe' },
    );
  const obj = {
    price_data: bars().map((b) => ({ ...b, symbol: 'ABC' })),
    backtest_run: [{ id: 'old' }],
    strategy: [{ ema_fast: 9 }],
  };
  const input = join(root, 'old.json');
  writeFileSync(input, JSON.stringify(obj));
  run('migrate', '--input', input);
  const archive = join(
    root,
    readdirSync(root).find((f) => f.startsWith('archive-')),
  );
  assert.deepEqual(JSON.parse(readFileSync(join(archive, 'archive.json'))), obj);
  run(
    'run',
    '--input',
    join(archive, 'prices.json'),
    '--strategy',
    join(archive, 'strategy-1.json'),
    '--from',
    cfg.from,
    '--to',
    cfg.to,
  );
  run('demo', '--walk', '60,20');
  run('demo', '--split', '2025-07-01');
  const reports = readdirSync(root)
    .filter((f) => /^(demo|run)-/.test(f))
    .map((f) => JSON.parse(readFileSync(join(root, f, 'result.json'))));
  assert.equal(reports.length, 3);
  assert.equal(reports.find((r) => r.walk).walk.summary.windowCount, 9);
  assert.equal(reports.find((r) => r.split).split[1].capital, 100000);
  assert.equal(reports.find((r) => !r.synthetic).summary.count, 1);
});

test('optional relative ranking compares both directions to aligned 20-session SPY return', () => {
  const spy = dates.slice(0, 55).map((_, i) => flat(i, 100 + i));
  const mixed = { A: bars(), B: bars(-1), SPY: spy };
  assert.equal(runPortfolio(mixed, { ...cfg, slots: 1 }).trades[0].symbol, 'A');
  assert.equal(runPortfolio(mixed, { ...cfg, slots: 1, relative: true }).trades[0].symbol, 'B');
  assert.throws(() => runPortfolio({ A: bars() }, { ...cfg, relative: true }), /SPY required/);
});
