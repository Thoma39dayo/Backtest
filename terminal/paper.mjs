import { variants } from './strategies27.mjs';
import { checkDate, runPortfolio } from './portfolio.mjs';
import { relaxed } from './research.mjs';
import { demo, decode, download, symbolName } from './data.mjs';
import { addDays, isUsTradingDay } from '../server/modules/data-import/trading-calendar.ts';

const ny = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
export function completed(now = new Date()) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    ny.formatToParts(now).map((t) => [t.type, t.value]),
  );
  let d = year + '-' + month + '-' + day;
  if (hour + minute < '1615') d = addDays(d, -1);
  while (!isUsTradingDay(d)) d = addDays(d, -1);
  return d;
}
function session(d, step) {
  do {
    d = addDays(d, step);
  } while (!isUsTradingDay(d));
  return d;
}
function demoData() {
  const series = demo();
  series.SPY = series['DEMO-A'].map(({ tradeDate }, i) => {
    const close = 400 + i / 5;
    return { tradeDate, close, open: close, high: close + 1, low: close - 1, volume: 100000 };
  });
  return { series, metadata: {} };
}
function validate(data, symbols, limit) {
  const { series } = data;
  if (!series.SPY || !symbols.some((s) => !['SPY', 'QQQ'].includes(s)))
    throw Error('請提供 SPY 及至少一隻可交易股票。');
  if (
    symbols.filter((s) => s !== 'SPY' && s !== 'QQQ').length > 500 ||
    Object.keys(series).sort().join() !== symbols.join()
  )
    throw Error('股票池須保持一致，上限 500 隻股票（另加 SPY 及 QQQ）。');
  for (const s of symbols) {
    if (series[s].at(-1)?.tradeDate !== limit)
      throw Error(s + ' 缺少 ' + limit + ' 收市資料，或尾日不一致。');
  }
}
function file(input) {
  if (typeof input.text !== 'string' || !/\.(json|csv)$/i.test(input.filename))
    throw Error('請選擇日線 CSV 或 JSON。');
  return decode(input.text, input.filename);
}
export async function createBook(input, latest = completed(), fetchData = download) {
  const mode = input.mode;
  if (!['demo', 'replay', 'file', 'yahoo'].includes(mode)) throw Error('Unknown account mode');
  const replay = ['demo', 'replay'].includes(mode);
  const name =
    String(input.name || '').trim() || (mode === 'demo' ? '離線示範' : replay ? '歷史重播' : '前向模擬');
  if (name.length > 48) throw Error('戶口名稱太長');
  const preset = mode === 'demo' ? 'regime' : (input.preset ?? 'regime');
  if (
    !Object.hasOwn(variants, preset) &&
    !['base', 'regime', 'volume', 'dynamic', 'combined', 'trio'].includes(preset)
  )
    throw Error('Unknown preset');
  const rules = {
    regime: Object.hasOwn(variants, preset) || ['regime', 'combined'].includes(preset),
    volume: ['volume', 'combined'].includes(preset),
    dynamic: ['dynamic', 'combined'].includes(preset),
  };
  let data, symbols;
  if (mode === 'yahoo') {
    symbols = [
      ...new Set([
        ...String(input.tickers ?? '')
          .split(',')
          .map(symbolName),
        'SPY',
      ]),
    ].sort();
    if (symbols.filter((s) => s !== 'SPY' && s !== 'QQQ').length > 500)
      throw Error('最多 500 隻股票（另加 SPY 及 QQQ）');
    data = await fetchData(symbols, latest, latest, 70);
  } else {
    data = mode === 'demo' ? demoData() : file(input);
    symbols = Object.keys(data.series).sort();
  }
  const limit = replay ? data.series.SPY?.at(-1)?.tradeDate : latest;
  validate(data, symbols, limit);
  if (!isUsTradingDay(limit) || limit > latest) throw Error('只接受已完成交易日。');
  const from = mode === 'demo' ? '2025-01-01' : replay ? checkDate(input.from) : latest;
  const cursor = mode === 'demo' ? '2025-11-07' : replay ? checkDate(input.cursor || limit) : latest;
  if (cursor < from || cursor > limit || !isUsTradingDay(cursor))
    throw Error('重播日期須為開始日至資料尾日之間的交易日。');
  return {
    mode,
    name,
    replay,
    from,
    cursor,
    limit,
    symbols,
    preset,
    rules,
    capital: Number(input.capital ?? 100000),
    series: data.series,
    metadata: data.metadata,
    notes: [],
  };
}

export function review(book) {
  if (book.preset === 'trio') throw Error('Use groupReview for A/B/C');
  const { from, cursor: to, capital, mode, rules, series } = book;
  // Portfolio filters every input at the cursor before computing any indicators.
  const r = runPortfolio(series, {
    from,
    to,
    capital,
    paper: true,
    partial: book.replay,
    synthetic: mode === 'demo',
    strategy: relaxed,
    strategyVersion: Object.hasOwn(variants, book.preset) ? variants[book.preset] : 'Relaxed Long',
    variant: Object.hasOwn(variants, book.preset) ? book.preset : undefined,
    lab: { rules },
  });
  const { curve, signals, trades, paper, summary, warnings, accounting, params, benchmarks } = r;
  if (book.watch)
    warnings.push(
      '固定觀察名單取自 2024 年底，初次下載略過 ' +
        book.watch.excluded.length +
        ' 隻缺價股票，詳見匯出 JSON。',
    );
  if (Object.values(book.metadata).some((x) => x.endsWith(' / raw')))
    warnings.push('有日線未復權，拆股及派息可能影響結果。');
  return {
    audit: {
      engineVersion: r.engineVersion,
      strategyVersion: r.strategyVersion,
      executionMode: r.executionMode,
      execution: r.execution,
      costs: r.costs,
      sources: r.sources,
      diagnostics: r.diagnostics,
    },
    curve,
    signals,
    trades,
    paper,
    summary,
    warnings,
    accounting,
    params,
    benchmarks,
    capital,
    rules,
    mode,
    from: r.first,
    last: r.last,
    next: session(to, 1),
    name: book.name,
    notes: book.notes,
    preset: book.preset,
    end: book.limit,
    replay: book.replay,
    metadata: book.metadata,
    watch: book.watch,
  };
}

// Return a fresh candidate record. The server persists only after a complete replay and reconciliation.
export async function change(book, input, latest = completed(), fetchData = download) {
  if (input.action === 'note') {
    const text = String(input.note ?? '').trim();
    if (!text || text.length > 1000) throw Error('筆記須為 1 至 1,000 字。');
    return { ...book, notes: [...book.notes, { date: book.cursor, text }] };
  }
  if (input.action === 'step' && book.replay && [1, 5, 'end'].includes(input.days)) {
    let cursor = book.cursor;
    if (input.days === 'end') cursor = book.limit;
    else for (let n = 0; n < input.days && cursor < book.limit; n++) cursor = session(cursor, 1);
    if (cursor === book.cursor) throw Error('已到最後一日。');
    return { ...book, cursor };
  }
  if (input.action !== 'refresh' || book.replay) throw Error('此戶口不支援這項操作。');
  if (latest <= book.cursor) return book;
  const { symbols } = book;
  const data = book.mode === 'file' ? file(input) : await fetchData(symbols, book.cursor, latest, 0);
  validate(data, symbols, latest);
  const series = {};
  for (const s of symbols) {
    const old = book.series[s],
      next = data.series[s];
    const overlap = next.findIndex((b) => b.tradeDate === book.cursor);
    if (data.metadata[s] !== book.metadata[s] || overlap < 0)
      throw Error(s + ' 請沿用同一資料來源、調整方式，並包括 ' + book.cursor + ' 作核對。');
    const known = new Map(old.map((b) => [b.tradeDate, b]));
    for (const bar of next.slice(0, overlap + 1)) {
      const prev = known.get(bar.tradeDate);
      if (!prev && bar.tradeDate < old[0].tradeDate) continue;
      if (
        !prev ||
        prev.volume !== bar.volume ||
        ['open', 'high', 'low', 'close'].some((k) => Math.abs(prev[k] - bar[k]) > 1e-6 * prev[k])
      )
        throw Error(s + ' ' + bar.tradeDate + ' 歷史報價或復權基準有變，已暫停。請核對資料或另開戶口。');
    }
    series[s] = old.concat(next.slice(overlap + 1));
  }
  return { ...book, series, limit: latest, cursor: latest };
}
