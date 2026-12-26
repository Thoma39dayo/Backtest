import { parentPort, workerData } from 'node:worker_threads';
import { analyse29, annual29, experiment29 } from './capital29.mjs';
export async function capitalBook(book, rate) {
  const demo = book.mode === 'demo';
  const windows = annual29(book.from, book.cursor);
  const raw = await experiment29(windows, async () => ({ series: book.series, synthetic: demo }), {
    capital: book.capital,
    rate,
    type: demo ? 'demo' : 'fixed',
    metadata: book.metadata,
  });
  return analyse29(raw);
}
if (parentPort) {
  try {
    parentPort.postMessage({ report: await capitalBook(workerData.book, workerData.rate) });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
}
