// Create a dated, fixed watchlist for forward paper trading only.
import { readFile, mkdir, writeFile, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { download, normalize } from './data.mjs';
import { completed } from './paper.mjs';
import { checksum } from './portfolio.mjs';
import { addDays, getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';

export async function watch({
  folder = 'backtest-local',
  date = completed(),
  limit = 300,
  fetchData = download,
  delay = 450,
  log = console.log,
} = {}) {
  const members = JSON.parse(await readFile(new URL('./members27.json', import.meta.url), 'utf8'));
  const candidates = Object.keys(members)
    .filter((s) => members[s].at(-1).to === '2024-12-31')
    .sort((a, b) => checksum(a).localeCompare(checksum(b), 'en'));
  const sessions = getUsTradingDays(addDays(date, -150), date).slice(-70);
  const cache = join(folder, 'watch27-cache', date);
  await mkdir(cache, { recursive: true });
  const rows = [],
    excluded = [],
    accepted = [];
  let failures = 0;
  for (const symbol of ['SPY', 'QQQ', ...candidates]) {
    if (accepted.length === limit + 2) break;
    const path = join(cache, symbol + '.json');
    let prices;
    try {
      try {
        prices = JSON.parse(await readFile(path, 'utf8'));
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        prices = (await fetchData([symbol], date, date, 70)).rows.filter((x) => x.date >= sessions[0]);
      }
      const bars = normalize(prices).series[symbol];
      if (
        !bars ||
        bars.length !== sessions.length ||
        bars.some((b, i) => b.tradeDate !== sessions[i]) ||
        prices.some((x) => x.symbol !== symbol)
      )
        throw Error('incomplete daily history');
    } catch (e) {
      if (['SPY', 'QQQ'].includes(symbol) || /429|403/.test(e.message) || ++failures >= 5)
        throw Error(symbol + ' ' + e.message + '，已停止，稍後可重試。');
      excluded.push({ symbol, reason: e.message });
      log('略過', symbol, e.message);
      continue;
    }
    failures = 0;
    await writeFile(path, JSON.stringify(prices));
    rows.push(...prices);
    accepted.push(symbol);
    if (accepted.length % 25 === 2) log(accepted.length - 2, '/', limit, date);
  }
  if (accepted.length !== limit + 2) throw Error('未能取得足夠股票。');
  const out = await mkdtemp(join(folder, 'watch27-'));
  await writeFile(join(out, 'prices.json'), JSON.stringify({ price_data: rows }));
  await writeFile(
    join(out, 'selection.json'),
    JSON.stringify(
      {
        date,
        accepted,
        excluded,
        source: '2024-12-31 historical roster, fixed for forward simulation only',
      },
      null,
      2,
    ),
  );
  log('前向模擬日線', join(out, 'prices.json'), '略過', excluded.length);
  return { out, accepted, excluded };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await watch();
