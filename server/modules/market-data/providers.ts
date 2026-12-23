import axios from 'axios';

export interface ProviderBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjustedClose: number;
  volume: number;
  splitFactor?: number;
  dividend?: number;
}

export interface ProviderFetchResult {
  provider: string;
  adjustmentMethod: string;
  bars: ProviderBar[];
  warnings: string[];
}

export interface MarketDataProvider {
  id: string;
  label: string;
  requiresKey: boolean;
  envVar: string;
  note: string;
  configured(): boolean;
  fetchDaily(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult>;
}

const HTTP_TIMEOUT_MS = 20000;

function toDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(0, 10);
}

function toDateFromMs(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

function describeAxiosError(providerLabel: string, error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const rawBody =
      typeof error.response?.data === 'string'
        ? error.response.data.slice(0, 160)
        : '';
    if (status === 429) {
      return `${providerLabel} 触发限流（HTTP 429），请降低请求频率后重试`;
    }
    if (status === 403) {
      return `${providerLabel} 返回 HTTP 403（数据源拒绝访问或令牌无权限）${rawBody ? `：${rawBody}` : ''}`;
    }
    if (status === 401) {
      return `${providerLabel} 返回 HTTP 401（API 密钥无效）`;
    }
    if (status) {
      return `${providerLabel} 返回 HTTP ${status}${rawBody ? `：${rawBody}` : ''}`;
    }
    return `${providerLabel} 请求失败：${error.code ?? error.message}`;
  }
  if (error instanceof Error) return `${providerLabel} 请求失败：${error.message}`;
  return `${providerLabel} 请求失败`;
}

class YahooProvider implements MarketDataProvider {
  id = 'yahoo';
  label = 'Yahoo Finance';
  requiresKey = false;
  envVar = '';
  note = '免费、无需密钥；可能被限流或拒绝非浏览器请求';

  configured(): boolean {
    return true;
  }

  async fetchDaily(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult> {
    const period1 = Math.floor(Date.parse(`${startDate}T00:00:00Z`) / 1000);
    const period2 = Math.floor(Date.parse(`${endDate}T23:59:59Z`) / 1000);
    const url =
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
      `?period1=${period1}&period2=${period2}&interval=1d&events=div%2Csplit`;
    let data: Record<string, unknown>;
    try {
      const res = await axios.get(url, {
        timeout: HTTP_TIMEOUT_MS,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
          Accept: 'application/json',
        },
      });
      data = res.data as Record<string, unknown>;
    } catch (error) {
      throw new Error(describeAxiosError(this.label, error));
    }
    const chart = (data.chart ?? {}) as Record<string, unknown>;
    if (chart.error) {
      throw new Error(
        `${this.label} 返回错误：${JSON.stringify(chart.error).slice(0, 200)}`,
      );
    }
    const results = (chart.result ?? []) as Record<string, unknown>[];
    const result = results[0];
    if (!result) {
      return { provider: this.id, adjustmentMethod: 'total_return', bars: [], warnings: [] };
    }
    const timestamps = (result.timestamp ?? []) as number[];
    const indicators = (result.indicators ?? {}) as Record<string, Record<string, unknown>[]>;
    const quote = (indicators.quote ?? [])[0] ?? {};
    const adjArray = ((indicators.adjclose ?? [])[0]?.adjclose ?? []) as (number | null)[];
    const opens = (quote.open ?? []) as (number | null)[];
    const highs = (quote.high ?? []) as (number | null)[];
    const lows = (quote.low ?? []) as (number | null)[];
    const closes = (quote.close ?? []) as (number | null)[];
    const volumes = (quote.volume ?? []) as (number | null)[];
    const bars: ProviderBar[] = [];
    for (let i = 0; i < timestamps.length; i += 1) {
      const open = opens[i];
      const high = highs[i];
      const low = lows[i];
      const close = closes[i];
      if (
        open == null ||
        high == null ||
        low == null ||
        close == null ||
        !(open > 0 && high > 0 && low > 0 && close > 0)
      ) {
        continue;
      }
      const adjusted = adjArray[i] != null ? Number(adjArray[i]) : close;
      bars.push({
        date: toDate(timestamps[i]),
        open,
        high,
        low,
        close,
        adjustedClose: adjusted,
        volume: volumes[i] ?? 0,
      });
    }
    return {
      provider: this.id,
      adjustmentMethod: 'total_return',
      bars,
      warnings: bars.length === 0 ? ['数据源未返回该区间数据'] : [],
    };
  }
}

class AlphaVantageProvider implements MarketDataProvider {
  id = 'alpha_vantage';
  label = 'Alpha Vantage';
  requiresKey = true;
  envVar = 'ALPHA_VANTAGE_API_KEY';
  note = '免费密钥限流 5 次/分钟、500 次/天';

  configured(): boolean {
    return Boolean(process.env.ALPHA_VANTAGE_API_KEY);
  }

  private async request(functionName: string, symbol: string, key: string, full: boolean): Promise<Record<string, unknown>> {
    const url =
      `https://www.alphavantage.co/query?function=${functionName}` +
      `&symbol=${encodeURIComponent(symbol)}&outputsize=${full ? 'full' : 'compact'}&apikey=${encodeURIComponent(key)}`;
    try {
      const res = await axios.get(url, {
        timeout: HTTP_TIMEOUT_MS,
        headers: { Accept: 'application/json' },
      });
      return res.data as Record<string, unknown>;
    } catch (error) {
      throw new Error(describeAxiosError(this.label, error));
    }
  }

  async fetchDaily(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult> {
    const key = process.env.ALPHA_VANTAGE_API_KEY;
    if (!key) {
      throw new Error(`${this.label} 未配置环境变量 ${this.envVar}`);
    }
    let data = await this.request('TIME_SERIES_DAILY_ADJUSTED', symbol, key, true);
    let adjusted = true;
    const info = data['Information'] ?? data['Note'] ?? data['Error Message'];
    if (info) {
      const message = String(info);
      if (message.includes('premium')) {
        data = await this.request('TIME_SERIES_DAILY', symbol, key, true);
        adjusted = false;
        const info2 = data['Information'] ?? data['Note'] ?? data['Error Message'];
        if (info2) {
          throw new Error(`${this.label} 返回提示：${String(info2).slice(0, 200)}`);
        }
      } else {
        throw new Error(`${this.label} 返回提示：${message.slice(0, 200)}`);
      }
    }
    const seriesKey = Object.keys(data).find((k: string): boolean =>
      k.includes('Time Series'),
    );
    const series = seriesKey
      ? (data[seriesKey] as Record<string, Record<string, string>>)
      : {};
    const bars: ProviderBar[] = [];
    for (const [date, row] of Object.entries(series)) {
      if (date < startDate || date > endDate) continue;
      const open = Number(row['1. open']);
      const high = Number(row['2. high']);
      const low = Number(row['3. low']);
      const close = Number(row['4. close']);
      const adjRaw = adjusted ? row['5. adjusted close'] : undefined;
      const adjustedClose = adjRaw !== undefined ? Number(adjRaw) : close;
      const volume = Number(row['6. volume'] ?? row['5. volume'] ?? 0);
      const dividend = adjusted ? Number(row['7. dividend amount'] ?? 0) : 0;
      const split = adjusted ? Number(row['8. split coefficient'] ?? 1) : 1;
      if (!(open > 0 && high > 0 && low > 0 && close > 0)) continue;
      bars.push({
        date,
        open,
        high,
        low,
        close,
        adjustedClose,
        volume,
        dividend,
        splitFactor: split,
      });
    }
    bars.sort((a: ProviderBar, b: ProviderBar) => (a.date < b.date ? -1 : 1));
    return {
      provider: this.id,
      adjustmentMethod: adjusted ? 'total_return' : 'raw',
      bars,
      warnings: adjusted
        ? []
        : ['当前密钥仅支持未复权日线（TIME_SERIES_DAILY），未包含分红/拆股调整'],
    };
  }
}

class PolygonProvider implements MarketDataProvider {
  id = 'polygon';
  label = 'Polygon.io';
  requiresKey = true;
  envVar = 'POLYGON_API_KEY';
  note = '免费档 5 次/分钟；聚合接口可直接返回复权数据';

  configured(): boolean {
    return Boolean(process.env.POLYGON_API_KEY);
  }

  async fetchDaily(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult> {
    const key = process.env.POLYGON_API_KEY;
    if (!key) {
      throw new Error(`${this.label} 未配置环境变量 ${this.envVar}`);
    }
    const url =
      `https://api.polygon.io/v2/aggs/ticker/${encodeURIComponent(symbol)}/range/1/day/${startDate}/${endDate}` +
      `?adjusted=true&sort=asc&limit=50000&apiKey=${encodeURIComponent(key)}`;
    let data: Record<string, unknown>;
    try {
      const res = await axios.get(url, {
        timeout: HTTP_TIMEOUT_MS,
        headers: { Accept: 'application/json' },
      });
      data = res.data as Record<string, unknown>;
    } catch (error) {
      throw new Error(describeAxiosError(this.label, error));
    }
    if (data.status === 'ERROR' || data.error) {
      throw new Error(`${this.label} 返回错误：${String(data.error ?? data.message ?? '').slice(0, 200)}`);
    }
    const results = (data.results ?? []) as Record<string, number>[];
    const bars: ProviderBar[] = results.map((r: Record<string, number>) => ({
      date: toDateFromMs(r.t),
      open: r.o,
      high: r.h,
      low: r.l,
      close: r.c,
      adjustedClose: r.c,
      volume: r.v ?? 0,
    }));
    return {
      provider: this.id,
      adjustmentMethod: 'total_return',
      bars,
      warnings: [],
    };
  }
}

class EodhdProvider implements MarketDataProvider {
  id = 'eodhd';
  label = 'EODHD';
  requiresKey = true;
  envVar = 'EODHD_API_TOKEN';
  note = '支持日线含 adjusted_close；免费 demo 令牌仅限 AAPL/TSLA 等少数标的';

  configured(): boolean {
    return Boolean(process.env.EODHD_API_TOKEN);
  }

  async fetchDaily(
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult> {
    const key = process.env.EODHD_API_TOKEN;
    if (!key) {
      throw new Error(`${this.label} 未配置环境变量 ${this.envVar}`);
    }
    const ticker = symbol.includes('.') ? symbol : `${symbol}.US`;
    const url =
      `https://eodhd.com/api/eod/${encodeURIComponent(ticker)}` +
      `?api_token=${encodeURIComponent(key)}&fmt=json&from=${startDate}&to=${endDate}`;
    let data: unknown;
    try {
      const res = await axios.get(url, {
        timeout: HTTP_TIMEOUT_MS,
        headers: { Accept: 'application/json' },
      });
      data = res.data;
    } catch (error) {
      throw new Error(describeAxiosError(this.label, error));
    }
    if (!Array.isArray(data)) {
      throw new Error(`${this.label} 返回格式异常：${JSON.stringify(data).slice(0, 160)}`);
    }
    const rows = data as Record<string, unknown>[];
    const bars: ProviderBar[] = rows
      .map((row: Record<string, unknown>) => ({
        date: String(row.date ?? '').slice(0, 10),
        open: Number(row.open),
        high: Number(row.high),
        low: Number(row.low),
        close: Number(row.close),
        adjustedClose: Number(row.adjusted_close ?? row.close),
        volume: Number(row.volume ?? 0),
      }))
      .filter(
        (b: ProviderBar) =>
          b.date !== '' &&
          b.open > 0 &&
          b.high > 0 &&
          b.low > 0 &&
          b.close > 0,
      );
    bars.sort((a: ProviderBar, b: ProviderBar) => (a.date < b.date ? -1 : 1));
    return {
      provider: this.id,
      adjustmentMethod: 'total_return',
      bars,
      warnings: bars.length === 0 ? ['数据源未返回该区间数据'] : [],
    };
  }
}

export const MARKET_DATA_PROVIDERS: MarketDataProvider[] = [
  new AlphaVantageProvider(),
  new PolygonProvider(),
  new EodhdProvider(),
  new YahooProvider(),
];
