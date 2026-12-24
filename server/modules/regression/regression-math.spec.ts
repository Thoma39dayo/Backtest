import { it } from 'node:test';
import assert from 'node:assert/strict';
import { buildWindows, MAX_RESULTS, summarize, type Observation } from './regression-math.ts';

function sample(startIdx: number, returnPct: number, sharpe: number | null = null): Observation {
  return { startIdx, endIdx: startIdx + 9, sample: 'in_sample', returnPct, sharpe };
}

it('counts out-of-sample returns once even if the training period also earns 10%', () => {
  const stats = summarize(
    [sample(0, 10, 7), { ...sample(10, 10), sample: 'out_of_sample' }],
    'walk_forward',
  );
  assert.equal(stats.compoundedReturnPct, 10);
  assert.equal(stats.windowCount, 1);
  assert.equal(stats.avgWindowSharpeRatio, null);
  assert.equal(stats.inSampleAvgReturnPct, 10);
});

it('compounds contiguous windows and omits undefined Sharpe values', () => {
  const stats = summarize([sample(10, -10, 2), sample(0, 10)], 'non_overlapping');
  assert.equal(stats.compoundedReturnPct, -1);
  assert.equal(stats.avgWindowSharpeRatio, 2);
  assert.equal(stats.positiveWindowRate, 50);
  assert.equal(stats.medianWindowReturnPct, 0);
});

it('does not compound overlapping or gapped periods', () => {
  for (const offset of [0, 5, 11]) {
    const stats = summarize([sample(0, 10), sample(offset, 20)], 'rolling');
    assert.equal(stats.compoundedReturnPct, null);
    assert.equal(stats.overlapping, offset < 10);
  }
});

it('supports default 60/20 windows over 2256 sessions', () => {
  for (const mode of ['rolling', 'expanding', 'walk_forward'] as const) {
    const windows = buildWindows(2256, 60, 20, mode);
    assert.equal(windows.length, mode === 'walk_forward' ? 218 : 110);
    assert.ok(windows.length <= MAX_RESULTS);
    assert.ok(windows.every((w) => w.endIdx < 2256));
  }
});

it('rejects invalid, empty or discontinuous out-of-sample results', () => {
  assert.throws(() => buildWindows(200, 60, 1, 'walk_forward'));
  assert.throws(() => summarize([sample(0, 10)], 'walk_forward'));
  assert.throws(() => summarize([sample(0, NaN)], 'rolling'));
  assert.throws(() =>
    summarize(
      [0, 11].map((i) => ({
        ...sample(i, 10),
        sample: 'out_of_sample',
      })),
      'walk_forward',
    ),
  );
});
