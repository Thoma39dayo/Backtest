import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { panel, snapshot, mergeCore } from './breadth.mjs';

const dates = getUsTradingDays('2017-09-01', '2018-02-28');
const first = '2018-01-02',
  last = '2018-02-28';
const span = { from: first, to: last };
const header = 'date,open,high,low,close,volume,adj_close';
const quote = (d) => [d, 100, 103, 96, 101, 1000, 101].join(',');
function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'breadth-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function fixture(dir, name, days = dates) {
  writeFileSync(join(dir, name + '.csv'), [header, ...days.map(quote)].join('\n'));
}
test('snapshot respects effective dates, exclusive removals and symbol continuity', async () => {
  const s = await snapshot();
  assert.equal(Object.keys(s).length, 283);
  assert.equal(s.META.length, 1);
  assert.equal(s.META[0].from, first);
  assert.equal(s.MSTR[0].from, '2024-12-23');
  // AAL left NDX earlier, but remains in the S&P sample until the 2024-09-23 removal.
  assert.equal(s.AAL.at(-1).to, '2024-09-20');
  assert.equal(s.SPLK.at(-1).to, '2024-03-15');
  assert.ok(!s.FB && !s.SPY && !s.QQQ);
});
test('roster audit includes missing data in the denominator and refuses silent omissions', async (t) => {
  const dir = temp(t);
  fixture(dir, 'AAPL');
  fixture(
    dir,
    'GAP',
    dates.filter((x) => x !== '2018-01-08'),
  );
  const roster = { AAPL: span, GAP: span, GONE: span };
  await assert.rejects(panel(dir, roster, first, last), /Missing or invalid/);
  const p = await panel(dir, roster, first, last, true);
  assert.equal(p.coverage.included, 1);
  assert.equal(p.coverage.pct, 33.33);
  assert.equal(p.audit[1].reason, 'calendar_gap 2018-01-08');
  assert.equal(p.audit[2].reason, 'missing_file');
  assert.ok(p.days.every((d) => d.expected === 3 && d.ready === 1));
});
test('coverage tracks actual warm-up and does not count membership gaps', async (t) => {
  const dir = temp(t);
  fixture(dir, 'A', dates.slice(dates.indexOf(first) - 49));
  const p = await panel(
    dir,
    {
      A: [
        { from: first, to: '2018-01-19' },
        { from: '2018-02-01', to: last },
      ],
    },
    first,
    last,
  );
  assert.equal(p.days[1].ready, 0);
  assert.equal(p.days[2].ready, 1);
  assert.equal(p.days.find((x) => x.date === '2018-01-22').covered, 0);
  assert.equal(p.coverage.coveredDays - p.coverage.readyDays, 2);
});
test('bad OHLC, foreign symbol and raw quotes are never admitted', async (t) => {
  const dir = temp(t);
  fixture(dir, 'A');
  writeFileSync(join(dir, 'B.csv'), header + '\n2018-01-02,100,99,90,95,5,95');
  writeFileSync(join(dir, 'C.csv'), 'symbol,' + header + '\nOTHER,' + quote(first));
  writeFileSync(join(dir, 'D.csv'), 'date,open,high,low,close,volume\n2018-01-02,100,101,99,100,55');
  const p = await panel(dir, { A: span, B: span, C: span, D: span }, first, last, true);
  assert.deepEqual(Object.keys(p.universe), ['A']);
  assert.match(p.audit[1].reason, /invalid OHLCV/);
  assert.equal(p.audit[2].reason, 'ticker_mismatch');
  assert.equal(p.audit[3].reason, 'unadjusted');
});
test('combined basket retains original quotes once, honours IPO and never trades benchmarks', () => {
  const core = { X: [{ tradeDate: '2018-01-05' }], SPY: [], QQQ: [] };
  const pool = { series: { X: [{}], Y: [{}] }, universe: { X: [span], Y: [span] } };
  const combined = mergeCore(core, pool, span);
  assert.equal(combined.series.X, core.X);
  assert.deepEqual(Object.keys(combined.universe), ['X', 'Y']);
  assert.equal(combined.universe.X[0].from, '2018-01-05');
  assert.equal(pool.universe.X[0].from, first);
});
test('breadth CLI reports partial panels and exports independently reconcilable files', (t) => {
  const dir = temp(t);
  fixture(dir, 'AAPL');
  const input = join(dir, 'core.json');
  writeFileSync(
    input,
    JSON.stringify(
      ['SPY', 'QQQ', 'AAPL'].flatMap((symbol) =>
        dates.map((date) => ({
          symbol,
          date,
          open: 100,
          high: 103,
          low: 96,
          close: 101,
          volume: 1000,
          adjustedClose: 101,
        })),
      ),
    ),
  );
  execFileSync(
    process.execPath,
    [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      'terminal/cli.mjs',
      'breadth',
      '--input',
      input,
      '--quotes',
      dir,
      '--allow-incomplete',
      '--to',
      last,
      '--output',
      dir,
    ],
    { stdio: 'pipe' },
  );
  const folder = join(
    dir,
    readdirSync(dir).find((f) => f.startsWith('breadth-')),
  );
  const read = (f) => readFileSync(join(folder, f), 'utf8');
  const r = JSON.parse(read('result.json'));
  assert.equal(r.engineVersion, '2.4');
  assert.equal(r.breadth.coverage.included, 1);
  assert.ok(r.breadth.rows.every((x) => x.reconciled && x.count === 0));
  assert.match(read('index.html'), /排除紀錄/);
  assert.match(read('coverage.csv'), /missing_file/);
  assert.match(read('expanded-execution.csv'), /resolution/);
  assert.match(read('breadth.csv'), /歷史成分樣本/);
});
test('V2.7 later invalid quotes do not remove a valid training constituent', async (t) => {
  const dir = temp(t);
  writeFileSync(
    join(dir, 'AAPL.csv'),
    [header, ...dates.map(quote), '2018-03-01,100,101,102,100,9,100'].join('\n'),
  );
  const result = await panel(dir, { AAPL: [span] }, first, last, false, true);
  assert.equal(result.coverage.pct, 100);
  assert.equal(result.series.AAPL.at(-1).tradeDate, last);
});
