import { mkdtemp, writeFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { groupReview, restore28 } from './cohort28.mjs';
import { watch } from './watch27.mjs';
import { compareBook } from './compare27.mjs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { opener } from './platform.mjs';
import { createBook, review, change, completed } from './paper.mjs';

const root = fileURLToPath(new URL('../backtest-local/paper-v26/', import.meta.url));
function storage(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(folder, 'books.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS books(id INTEGER PRIMARY KEY, name TEXT, rev INTEGER, data TEXT)');
  db.exec(
    'CREATE TABLE IF NOT EXISTS history(book INTEGER, rev INTEGER, snapshot TEXT, PRIMARY KEY(book,rev))',
  );
  const list = () => db.prepare('SELECT id,name,rev FROM books ORDER BY id DESC').all();
  const get = (id) => {
    const row = db.prepare('SELECT rev,data FROM books WHERE id=?').get(id);
    if (!row) throw Error('找不到戶口。');
    return { rev: row.rev, book: JSON.parse(row.data) };
  };
  function save(book, id, rev = 0, report = review(book)) {
    db.exec('BEGIN IMMEDIATE');
    try {
      id = write(book, id, rev);
      db.prepare('INSERT INTO history VALUES (?,?,?)').run(id, rev + 1, JSON.stringify(report));
      db.exec('COMMIT');
      return id;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function write(book, id, rev) {
    const json = JSON.stringify(book);
    if (!id)
      return db.prepare('INSERT INTO books(name,rev,data) VALUES(?,1,?)').run(book.name, json)
        .lastInsertRowid;
    if (!db.prepare('UPDATE books SET rev=rev+1,data=? WHERE id=? AND rev=?').run(json, id, rev).changes)
      throw Error('戶口已更新，請重新載入。');
    return id;
  }
  return { get, list, save, close: () => db.close() };
}
async function readInput(req) {
  if (req.headers['content-type'] !== 'application/json') throw Error('Expected JSON');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 96 * 1024 * 1024) throw Error('檔案太大，上限 96 MiB。');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
export async function start({ folder = root, port = 8765, clock = completed, fetchData } = {}) {
  const store = storage(folder);
  if (!store.list().length) store.save(await createBook({ mode: 'demo' }));
  const assets = new Map(
    ['html', 'css', 'js'].map((ext) => [
      ext === 'html' ? '/' : '/dashboard.' + ext,
      [
        ext === 'js' ? 'text/javascript' : 'text/' + ext,
        readFileSync(new URL('dashboard.' + ext, import.meta.url)),
      ],
    ]),
  );
  for (const path of [
    'selection-ui.js',
    'capital-ui.js',
    'validation-ui.js',
    'tracking-ui.js',
    'validation.css',
  ])
    assets.set('/' + path, [
      path.endsWith('js') ? 'text/javascript' : 'text/css',
      readFileSync(new URL(path, import.meta.url)),
    ]);
  assets.set('/study-ui.js', ['text/javascript', readFileSync(new URL('study-ui.js', import.meta.url))]);
  let validating = false;
  let url,
    preparing = false;
  const server = createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    function send(status, obj) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(obj));
    }
    if ('http://' + req.headers.host !== url || (req.headers.origin && req.headers.origin !== url))
      return send(403, { error: 'Local requests only' });
    const asset = assets.get(req.url);
    if (req.method === 'GET' && asset) {
      res.writeHead(200, { 'Content-Type': asset[0] + '; charset=utf-8' });
      return res.end(asset[1]);
    }
    if (
      req.method !== 'POST' ||
      req.url !== '/api' ||
      req.headers.origin !== url ||
      req.headers['x-paper'] !== '2.6'
    )
      return send(403, { error: 'Local requests only' });
    try {
      const input = await readInput(req),
        latest = clock();
      let id = input.id,
        rev,
        book,
        previous;
      if (input.action === 'create') {
        if (input.mode === 'seed') book = await restore28(input.text, latest);
        else if (input.mode === 'watch') {
          if (preparing) throw Error('已在下載，請等候。');
          preparing = true;
          try {
            const list = await watch({ date: latest, folder: join(folder, 'watch'), fetchData });
            const text = readFileSync(join(list.out, 'prices.json'), 'utf8');
            book = await createBook({ ...input, text, filename: 'prices.json', mode: 'file' }, latest);
            book.mode = 'yahoo';
            book.watch = { date: latest, excluded: list.excluded };
          } finally {
            preparing = false;
          }
        } else book = await createBook(input, latest, fetchData);
        id = undefined;
      } else {
        if (input.action === 'read' && !id) id = store.list()[0].id;
        if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid account');
        ({ book, rev } = store.get(id));
        if (input.action !== 'read') {
          if (input.rev !== rev) return send(409, { error: '其他視窗已更新，請重新載入。' });
          if (['validate', 'capital', 'selection', 'scan30'].includes(input.action)) {
            const selection = input.action === 'selection' || input.action === 'scan30';
            const capitalStudy = input.action === 'capital';
            if (validating) return send(409, { error: '分析進行中，請稍後再試。' });
            validating = true;
            try {
              const report = await new Promise((resolve, reject) => {
                const w = new Worker(
                  new URL(
                    selection ? './job30.mjs' : capitalStudy ? './job29.mjs' : './job28.mjs',
                    import.meta.url,
                  ),
                  {
                    workerData: {
                      book,
                      scan: input.action === 'scan30',
                      rate: input.rate,
                      train: input.train,
                      test: input.test,
                    },
                  },
                );
                w.once('message', (r) => (r.error ? reject(Error(r.error)) : resolve(r.report)));
                w.once('error', reject);
                w.once('exit', () => reject(Error('研究程序已結束。')));
              });
              if (store.list().find((b) => b.id === id)?.rev !== rev)
                return send(409, { error: '戶口已更新，請重新載入。' });
              const dir = await mkdtemp(
                join(folder, selection ? 'selection30-' : capitalStudy ? 'capital29-' : 'validation28-'),
              );
              await writeFile(
                join(
                  dir,
                  selection ? 'selection.json' : capitalStudy ? 'capital.json' : 'validation.json',
                ),
                JSON.stringify({ bookId: id, revision: rev, ...report }),
              );
              console.log(
                selection ? 'V3.0 選股研究' : capitalStudy ? 'V2.9 資金效率研究' : 'V2.8 研究紀錄',
                dir,
              );
              return send(200, report);
            } finally {
              validating = false;
            }
          }
          if (input.action === 'compare') return send(200, compareBook(book, input.split));
          previous = book;
          book = await change(book, input, latest, fetchData);
        }
      }
      const result = groupReview(book);
      if (input.action !== 'read' && book !== previous) id = store.save(book, id, rev, result);
      const books = store.list();
      send(200, { ...result, id, books, rev: books.find((b) => b.id === id).rev, latest });
    } catch (e) {
      send(400, { error: e.message });
    }
  });
  server.on('close', store.close);
  await new Promise((resolve, reject) =>
    server.listen(port, '127.0.0.1', resolve).once('error', reject),
  );
  url = 'http://127.0.0.1:' + server.address().port;
  return { url, server };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { url } = await start();
  console.log('Backtest V3.0 · ' + url + '\n保持視窗開啟，按 Ctrl+C 停止。');
  if (!process.argv.includes('--no-open'))
    spawn(opener(), [url], { stdio: 'ignore', shell: false }).on('error', () =>
      console.log('請用瀏覽器開啟上述網址。'),
    );
}
