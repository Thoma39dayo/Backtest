import { parentPort, workerData } from 'node:worker_threads';
import { resilience28 } from './resilience28.mjs';
import { walk28, rolling } from './walk28.mjs';
import { analyse28 } from './analysis28.mjs';
import { getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export async function validateBook(book, train, test) {
  const plan = rolling(book.from, book.cursor, train, test);
  const load = async () => ({ series: book.series, synthetic: book.mode === 'demo' });
  const raw = await walk28(plan, load, { capital: book.capital });
  raw.sensitivity = await resilience28(raw, load);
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
