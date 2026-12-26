import { parentPort, workerData } from 'node:worker_threads';
import { annual29 } from './capital29.mjs';
import { replay30 } from './study30.mjs';
import { analyse30, scan30 } from './analysis30.mjs';
export async function researchBook30(book, onlyScan = false) {
  const data = { series: book.series, synthetic: book.mode === 'demo', metadata: book.metadata };
  const windows = annual29(book.from, book.cursor);
  const snapshot = scan30(data, windows.at(-1));
  const type = data.synthetic ? 'demo' : 'fixed';
  if (onlyScan || windows.some((w) => w.from === w.to)) return { version: '3.0', snapshot, type };
  const raw = await replay30(windows, async () => data, { type, capital: book.capital });
  return analyse30(raw, snapshot);
}
if (parentPort) {
  try {
    parentPort.postMessage({ report: await researchBook30(workerData.book, workerData.scan) });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
}
