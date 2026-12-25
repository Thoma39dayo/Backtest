import { parentPort, workerData } from 'node:worker_threads';
import { walk28, rolling } from './walk28.mjs';
import { analyse28 } from './analysis28.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export async function validateBook(book, train, test) {
  const plan = rolling(book.from, book.cursor, train, test);
  const raw = await walk28(
    plan,
    async () => ({ series: book.series, synthetic: book.mode === 'demo' }),
    { capital: book.capital },
  );
  raw.type = book.mode === 'demo' ? 'demo' : 'fixed';
  raw.through = book.cursor;
  raw.metadata = book.metadata;
  raw.unscored = getUsTradingDays(plan.at(-1).test.to, book.cursor).length - 1;
  return analyse28(raw);
}
if (parentPort) {
  try {
    parentPort.postMessage({
      report: await validateBook(workerData.book, workerData.train, workerData.test),
    });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
}
