import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { addDays, getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { checkDate, defaults } from './portfolio.mjs';

export function symbolName(value) {
  const s = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,15}$/.test(s)) throw Error('Invalid ticker: ' + s);
  return s;
}

export function csvRows(text) {
  let field = '',
    row = [],
    quoted = false;
  const rows = [];
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n' || c === '\r')) {
      row.push(field.trim());
      field = '';
      if (c !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted || rows.length < 2) throw Error('Invalid CSV or missing price rows');
  const keys = rows.shift();
  return rows.map((r, i) => {
    if (r.length !== keys.length) throw Error('CSV column count at row ' + (i + 2));
    return Object.fromEntries(keys.map((k, j) => [k, r[j]]));
  });
}

const canonical = (key) => key.replace(/[ _-]/g, '').toLowerCase();
export function normalize(rows, fallback) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Expected price_data, priceData or rows array');
  const series = Object.create(null),
    metadata = Object.create(null);
  for (const item of rows) {
    const r = Object.fromEntries(Object.entries(item).map(([k, v]) => [canonical(k), v]));
    const symbol = symbolName(r.symbol || fallback);
    const tradeDate = checkDate(r.tradedate ?? r.date);
    const fail = (reason) => {
      throw Error(symbol + ' ' + tradeDate + ' ' + reason);
    };
    const open = Number(r.open),
      high = Number(r.high),
      low = Number(r.low),
      close = Number(r.close);
    const volume = Number(r.volume);
    if (
      ![open, high, low, close].every((x) => x > 0 && Number.isFinite(x)) ||
      high < Math.max(open, close) ||
      low > Math.min(open, close) ||
      r.volume == null ||
      r.volume === '' ||
      !Number.isSafeInteger(volume) ||
      volume < 0
    )
      fail('invalid OHLCV');
    const adj = r.adjustedclose ?? r.adjclose;
    const hasAdj = adj != null && adj !== '';
    const method = r.adjustmentmethod || (hasAdj ? 'adjusted' : 'raw');
    const provider = r.datasource || 'file';
    if (provider === 'SYNTHETIC' || symbol === 'DEMO' || symbol.startsWith('DEMO-'))
      fail('synthetic data not permitted in a real run');
    if (!['raw', 'adjusted', 'split_adjusted', 'total_return'].includes(method))
      fail('unknown adjustment method');
    if (!hasAdj && ['adjusted', 'total_return'].includes(method)) fail('missing adjusted close');
    if (method === 'raw' && hasAdj && Number(adj) !== close) fail('raw and adjusted prices conflict');
    const factor = hasAdj ? Number(adj) / close : 1;
    if (!(factor > 0 && Number.isFinite(factor))) fail('invalid adjustment');
    const description = provider + ' / ' + method;
    if (metadata[symbol] && metadata[symbol] !== description)
      fail('mixed data source or adjustment basis');
    metadata[symbol] = description;
    (series[symbol] ??= []).push({
      tradeDate,
      open: open * factor,
      high: high * factor,
      low: low * factor,
      close: hasAdj ? Number(adj) : close,
      volume,
    });
  }
  for (const [s, bars] of Object.entries(series)) {
    bars.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
    if (bars.some((b, i) => i && b.tradeDate === bars[i - 1].tradeDate))
      throw Error(s + ' duplicate date');
  }
  return { series, metadata };
}

export function decode(text, file) {
  text = text.replace(/^\uFEFF/, '');
  const raw = /\.csv$/i.test(file) ? csvRows(text) : JSON.parse(text);
  const rows = Array.isArray(raw) ? raw : (raw.price_data ?? raw.priceData ?? raw.rows);
  return normalize(rows, raw.symbol ?? basename(file).replace(/\.[^.]+$/, ''));
}

export async function readPrices(path) {
  const files = (await stat(path)).isDirectory()
    ? (await readdir(path))
        .filter((f) => /\.(csv|json)$/i.test(f))
        .sort()
        .map((name) => join(path, name))
    : [path];
  if (!files.length) throw Error('No CSV or JSON price files found');
  const series = Object.create(null),
    metadata = Object.create(null);
  for (const f of files) {
    const data = decode(await readFile(f, 'utf8'), f);
    for (const s of Object.keys(data.series)) {
      if (series[s]) throw Error('More than one input for ' + s);
      series[s] = data.series[s];
      metadata[s] = data.metadata[s];
    }
  }
  return { series, metadata };
}

export function strategyConfig(input) {
  const src = input.paramsSnapshot ?? input.params_snapshot ?? input;
  const fields = Object.fromEntries(
    [...Object.entries(src), ...Object.entries(src.params ?? {})].map(([k, v]) => [canonical(k), v]),
  );
  const strategy = {};
  for (const key of Object.keys(defaults)) {
    const v = fields[canonical(key)];
    if (v === undefined) continue;
    if (v == null || v === '') throw Error('Empty strategy setting: ' + key);
    if (key === 'allowShort') {
      if (![true, false, 'true', 'false'].includes(v)) throw Error('Invalid allowShort');
      strategy[key] = String(v) === 'true';
    } else strategy[key] = Number(v);
  }
  if (!Object.keys(strategy).length) throw Error('No strategy settings found');
  return { strategy, strategyVersion: String(input.version ?? input.strategyVersion ?? 'custom') };
}

export function chartRows(symbol, payload) {
  const data = payload.chart?.result?.[0];
  const q = data?.indicators?.quote?.[0],
    adj = data?.indicators?.adjclose?.[0]?.adjclose;
  if (!data?.timestamp?.length || !q || !adj || data.meta?.symbol?.toUpperCase() !== symbol)
    throw Error(symbol + ' missing or mismatched Yahoo adjusted history');
  if (data.meta.currency !== 'USD' || data.meta.exchangeTimezoneName !== 'America/New_York')
    throw Error(symbol + ' expected a USD US-market series');
  return data.timestamp.map((t, i) => ({
    symbol,
    date: new Date(t * 1000).toISOString().slice(0, 10),
    open: q.open[i],
    high: q.high[i],
    low: q.low[i],
    close: q.close[i],
    volume: q.volume[i],
    adjustedClose: adj[i],
    adjustmentMethod: 'total_return',
    dataSource: 'yahoo',
  }));
}

export async function download(symbols, from, to, warmup, fetcher = fetch) {
  const start = addDays(from, -Math.ceil(warmup * 1.7) - 20);
  const period1 = Date.parse(start) / 1000,
    period2 = Date.parse(addDays(to, 1)) / 1000;
  const rows = [];
  for (const symbol of symbols) {
    const url =
      'https://query1.finance.yahoo.com/v8/finance/chart/' +
      symbol +
      '?period1=' +
      period1 +
      '&period2=' +
      period2 +
      '&interval=1d&events=div%2Csplit';
    const res = await fetcher(url, {
      signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok)
      throw Error(symbol + ' Yahoo HTTP ' + res.status + '; use --input with local CSV or JSON');
    rows.push(...chartRows(symbol, await res.json()).filter((r) => r.date >= start && r.date <= to));
    if (symbol !== symbols.at(-1)) await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return { ...normalize(rows), rows };
}

// Offline, deterministic and intentionally stylised. Never used for real data failures.
export function demo() {
  const dates = getUsTradingDays('2024-09-01', '2025-12-31');
  const series = {};
  for (const [name, offset, sign] of [
    ['DEMO-A', 0, 1],
    ['DEMO-B', 0, 1],
    ['DEMO-C', 0, 1],
    ['DEMO-E', 0, 1],
    ['DEMO-D', 24, -1],
  ]) {
    series[name] = dates.map((tradeDate, i) => {
      const phase = (i + offset) % 62;
      const base = sign > 0 ? 70 : 150;
      let close = phase < 30 ? base : phase < 49 ? 100 - sign : 100;
      if (phase >= 50) close += sign * (phase - 49) * 1.4;
      // Exercise both a reversal through the stop and a trailing exit after a trim.
      const reversal = (Math.floor((i + offset) / 62) + name.charCodeAt(5)) % 2 === 0;
      if (phase >= 51 && reversal) close = 100 - 3 * sign;
      if (phase >= 60 && !reversal) close = 100 + 3 * sign;
      const open = phase === 49 ? 100 - sign : close;
      const low = Math.min(open, close) - (phase === 49 ? 1 : phase < 49 ? 3 : 1);
      const high = Math.max(open, close) + (phase === 49 ? 1 : phase < 49 ? 3 : 1);
      return { tradeDate, open, high, low, close, volume: 100000 };
    });
  }
  return series;
}
