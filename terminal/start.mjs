// Text menu for macOS / Linux. All paths are relative to the project root.
import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readdir, access } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const root = 'backtest-local';
const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
const term = createInterface({ input: process.stdin, output: process.stdout });
async function ask(text, fallback = '') {
  const raw = (await term.question(text + (fallback ? ' [' + fallback + ']' : '') + ' › ')).trim();
  return raw || fallback;
}
async function pathPrompt() {
  const raw = await ask('拖入檔案或輸入路徑');
  return raw
    .replace(/^(['"])(.*)\1$/, '$2')
    .replace(/\\([ ()])/g, '$1')
    .replace(/^~\//, homedir() + '/');
}
async function saved() {
  const files = [];
  for (const folder of (await readdir(root).catch(() => [])).sort().reverse()) {
    const path = join(root, folder, 'prices.json');
    try {
      await access(path);
      files.push(path);
    } catch {
      continue;
    }
  }
  return files;
}
try {
  for (;;) {
    console.log(
      '\nBacktest 2.3　/　本機組合回測\n  1　離線示範\n  2　下載美股日線並回測\n  3　用本機 CSV 或 JSON 回測\n  4　匯入飛書 JSON 備份\n  5　重用已匯入或下載嘅日線\n  6　V2.3 研究比較及前進驗證（本機日線）\n  0　離開',
    );
    const mode = await ask('選擇', '1');
    if (mode === '0') break;
    const args = [];
    if (mode === '1') args.push('demo', '--open');
    else if (mode === '4') args.push('migrate', '--input', await pathPrompt());
    else if (['2', '3', '5', '6'].includes(mode)) {
      const study = mode === '6';
      args.push(study ? 'research' : 'run', '--open');
      if (mode === '2') {
        const list = await ask('股票代號，以逗號分隔', 'MU,AMD,SMCI,TSLA,AAPL,SPY,QQQ');
        args.push('--download', list);
      }
      if (mode === '3' || study) args.push('--input', await pathPrompt());
      if (mode === '5') {
        const files = await saved();
        if (!files.length) {
          console.log('未有儲存嘅日線。請先用選項 2 或 4。');
          continue;
        }
        files.forEach((f, i) => console.log(i + 1, f));
        const path = files[Number(await ask('檔案編號', '1')) - 1];
        if (!path) continue;
        args.push('--input', path);
      }
      args.push(
        '--from',
        await ask('開始日期', study ? '2018-01-01' : '2025-01-01'),
        '--to',
        await ask('結束日期', study ? '2024-12-31' : '2025-12-31'),
      );
      args.push('--capital', await ask('初始資金 USD', '100000'));
      if (
        (await ask('容許期初資料不足，延至預熱完成先評估？ y/n', study ? 'y' : 'n')).toLowerCase() ===
        'y'
      )
        args.push('--partial');
      if (study) {
        const walk = await ask('訓練日數,測試日數（輸入 0 跳過）', '504,126');
        if (walk !== '0') args.push('--walk', walk);
        if ((await ask('加入歷史成分股 JSON？ y/n', 'n')).toLowerCase() === 'y')
          args.push('--universe', await pathPrompt());
        if ((await ask('加入分鐘線 CSV 或 JSON？ y/n', 'n')).toLowerCase() === 'y')
          args.push('--minutes', await pathPrompt());
      } else if ((await ask('載入自訂策略 JSON？ y/n', 'n')).toLowerCase() === 'y')
        args.push('--strategy', await pathPrompt());
    } else continue;
    const run = spawnSync(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', cli, ...args],
      { stdio: 'inherit' },
    );
    if (run.error) console.error(run.error.message);
    if (run.signal) break;
  }
} finally {
  term.close();
}
