import { readFileSync, writeFileSync } from 'node:fs';
import { createBook, review } from './paper.mjs';
const [filename, from, out] = process.argv.slice(2);
if (!out || !out.endsWith('.html'))
  throw Error('Usage: node terminal/preview.mjs prices.json 2025-01-01 output.html');
const book = await createBook({
  mode: 'replay',
  filename,
  from,
  text: readFileSync(filename, 'utf8'),
  name: '美股動量組合',
});
const dates = review(book).curve.map((x) => x.date);
if (dates.length > 300) throw Error('Choose a start date within the last 300 sessions');
const snapshots = dates.map((cursor) => review({ ...book, cursor }));
const read = (ext) => readFileSync(new URL('dashboard.' + ext, import.meta.url), 'utf8');
const html = read('html')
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
