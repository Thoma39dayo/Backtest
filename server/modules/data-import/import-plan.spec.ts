import { it } from 'node:test';
import assert from 'node:assert/strict';
import { planImport } from './import-plan.ts';

const options = { source: 'yahoo', adjustmentMethod: 'total_return' };
const history = ['2025-03-03', '2025-03-04'].map((tradeDate) => ({
  tradeDate,
  open: 100,
  high: 101,
  low: 99,
  close: 100,
  volume: 10,
  adjustedClose: 100,
  dividend: 0,
  splitFactor: 0,
  dataSource: 'yahoo',
  adjustmentMethod: 'total_return',
}));

it('updates only revised historical prices and new sessions', () => {
  const revised = { ...history[0], adjustedClose: 50 };
  const next = { ...history[1], tradeDate: '2025-03-05' };
  assert.deepEqual(planImport(history, [revised, history[1], next], options), {
    changed: [revised, next],
    inserted: 1,
  });
  assert.deepEqual(planImport(history, history, options), { changed: [], inserted: 0 });
});

it('blocks incomplete adjustments and partial switches to raw CSV', () => {
  const csv = { source: 'CSV', adjustmentMethod: 'raw' };
  assert.ok('error' in planImport(history, [history[1]], options));
  assert.ok('error' in planImport(history, [history[1]], csv));
  assert.deepEqual(planImport(history, history, csv), { changed: history, inserted: 0 });
});
