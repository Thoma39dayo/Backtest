import { readFileSync, writeFileSync } from 'node:fs';
import { createBook, review } from './paper.mjs';
const [filename, from, out, preset = 'regime'] = process.argv.slice(2);
if (!out || !out.endsWith('.html'))
  throw Error('Usage: node terminal/preview.mjs prices.json 2025-01-01 output.html');
const book = await createBook({
  mode: 'replay',
  filename,
  from,
  text: readFileSync(filename, 'utf8'),
  name: '美股動量組合',
  preset,
});
const dates = review(book).curve.map((x) => x.date);
if (dates.length > 300) throw Error('Choose a start date within the last 300 sessions');
if (dates.length * book.symbols.length > 12000)
  throw Error('Too many symbol-days for offline preview. Shorten the range.');
if (dates.length === 1)
  book.name = book.symbols.filter((s) => !['SPY', 'QQQ'].includes(s)).length + ' 股收市掃描';
const snapshots = dates.map((cursor) => review({ ...book, cursor }));
const read = (ext) => readFileSync(new URL('dashboard.' + ext, import.meta.url), 'utf8');
const html = read('html')
  .replace('<script src="/selection-ui.js"></script>', '')
  .replace('<script src="/capital-ui.js"></script>', '')
  .replace('<script src="/tracking-ui.js"></script>', '')
  .replace('<script src="/validation-ui.js"></script>', '')
  .replace(/<link rel="stylesheet" href="\/validation.css"\s*\/>/, '')
  .replace('<script src="/study-ui.js"></script>', '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + read('css') + '</style>')
  .replace(
    '<script src="/dashboard.js"></script>',
    () =>
      '<script>window.paperPreview=' +
      JSON.stringify(snapshots).replaceAll('<', '\\u003c') +
      '</script><script>' +
      read('js') +
      '</script>',
  );
writeFileSync(out, html, { flag: 'wx' });
