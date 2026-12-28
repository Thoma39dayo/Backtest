import { checkDate, checksum } from './portfolio.mjs';
import { createBook, review } from './paper.mjs';
import { track28 } from './track28.mjs';
import { arms, strategies28 } from './walk28.mjs';

export function seed28(rows, date, skipped = []) {
  const payload = { format: 'paper-2.8-ABC', date, capital: 100000, skipped, price_data: rows };
  return { ...payload, digest: checksum(payload) };
}
export async function restore28(text, latest) {
  const { digest, ...seed } = JSON.parse(text);
  if (
    !digest ||
    checksum(seed) !== digest ||
    seed.format !== 'paper-2.8-ABC' ||
    seed.capital !== 100000 ||
    checkDate(seed.date) > latest ||
    !Array.isArray(seed.skipped) ||
    !seed.price_data?.length ||
    seed.price_data.some((x) => x.dataSource !== 'yahoo' || x.adjustmentMethod !== 'total_return')
  )
    throw Error('無效的 A/B/C 起始檔，請核對版本、日期及完整性。');
  const book = await createBook(
    {
      mode: 'file',
      filename: 'seed.json',
      text,
      preset: 'trio',
      capital: seed.capital,
      name: 'A/B/C · ' + seed.date,
    },
    seed.date,
  );
  if (
    book.symbols.length !== 302 ||
    !book.series.QQQ ||
    book.symbols.some((s) => book.series[s].length !== 70)
  )
    throw Error('起始檔需要 300 隻股票、SPY、QQQ 各 70 日。');
  return { ...book, mode: 'yahoo', watch: { date: seed.date, excluded: seed.skipped }, digest };
}

export function groupReview(book) {
  if (book.preset !== 'trio') return review(book);
  const portfolios = {};
  for (const [id, preset] of Object.entries(arms)) {
    const r = review({ ...book, preset, rules: { regime: true, volume: false, dynamic: false } });
    r.audit.engineVersion = '2.8.1';
    r.audit.seed = book.digest;
    r.audit.arm = id;
    r.audit.label = strategies28[id];
    if (
      !r.accounting.reconciled ||
      r.last !== book.cursor ||
      (portfolios.A && checksum(r.audit.sources) !== checksum(portfolios.A.audit.sources))
    )
      throw Error('A/B/C input mismatch');
    portfolios[id] = r;
  }
  return { portfolios, tracking: track28(portfolios) };
}
