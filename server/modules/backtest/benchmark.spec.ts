import { it } from 'node:test';
import assert from 'node:assert/strict';
import { endpointReturn } from './benchmark.ts';

const prices = new Map([
  ['2025-01-02', 50],
  ['2025-02-03', 100],
  ['2025-02-04', 110],
]);
it('aligns benchmarks to the actual first and last sessions of a late listing', () => {
  assert.equal(endpointReturn(prices, '2025-02-03', '2025-02-04'), 10);
  assert.equal(endpointReturn(prices, '2025-01-02', '2025-02-04'), 120);
});
it('does not silently substitute the nearest benchmark session', () => {
  assert.equal(endpointReturn(prices, '2025-02-01', '2025-02-04'), null);
  assert.equal(endpointReturn(prices, '2025-02-03', '2025-02-05'), null);
  assert.equal(endpointReturn(prices, '2025-02-03', '2025-02-03'), null);
});
