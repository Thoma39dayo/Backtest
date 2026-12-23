import { BadRequestException, Injectable } from '@nestjs/common';
import {
  MARKET_DATA_PROVIDERS,
  type MarketDataProvider,
  type ProviderBar,
  type ProviderFetchResult,
} from './providers';
import {
  DataImportService,
  checksumBars,
  isValidOhlc,
} from '@server/modules/data-import/data-import.service';
import { addDays } from '@server/modules/data-import/trading-calendar';
import type {
  BatchDownloadRequest,
  BatchDownloadResponse,
  CompletenessReport,
  DownloadMarketDataRequest,
  DownloadMarketDataResponse,
  MarketDataProviderInfo,
  MarketDataProviderListResponse,
  SymbolSearchItem,
  SymbolSearchResponse,
} from '@shared/api.interface';

export const VALIDATION_UNIVERSE: string[] = [
  'NVDA',
  'MU',
  'AMD',
  'TSLA',
  'PLTR',
  'COIN',
  'SMCI',
  'META',
  'AAPL',
  'MSFT',
];

export const BENCHMARK_SYMBOLS: string[] = ['SPY', 'QQQ'];

const SYMBOL_DIRECTORY: SymbolSearchItem[] = [
  { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'MU', name: 'Micron Technology Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'AMD', name: 'Advanced Micro Devices Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'TSLA', name: 'Tesla Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'PLTR', name: 'Palantir Technologies Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'COIN', name: 'Coinbase Global Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'SMCI', name: 'Super Micro Computer Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'META', name: 'Meta Platforms Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'AAPL', name: 'Apple Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE Arca', source: 'directory' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'IBM', name: 'International Business Machines', exchange: 'NYSE', source: 'directory' },
  { symbol: 'AMZN', name: 'Amazon.com Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'GOOGL', name: 'Alphabet Inc Class A', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'AVGO', name: 'Broadcom Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'NFLX', name: 'Netflix Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'CRWD', name: 'CrowdStrike Holdings Inc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'ARM', name: 'Arm Holdings plc', exchange: 'NASDAQ', source: 'directory' },
  { symbol: 'VRT', name: 'Vertiv Holdings Co', exchange: 'NYSE', source: 'directory' },
];

const THROTTLE_MS: Record<string, number> = {
  alpha_vantage: 1300,
  polygon: 12500,
  eodhd: 350,
  yahoo: 400,
};

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeSymbol(raw: string): string {
  const symbol = raw.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) {
    throw new BadRequestException('股票代码格式不正确（仅支持字母、数字、点与连字符）');
  }
  return symbol;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve: () => void) => setTimeout(resolve, ms));
}

@Injectable()
export class MarketDataService {
  private lastCallByProvider = new Map<string, number>();

  constructor(private readonly dataImportService: DataImportService) {}

  listProviders(): MarketDataProviderListResponse {
    const items: MarketDataProviderInfo[] = MARKET_DATA_PROVIDERS.map(
      (p: MarketDataProvider) => ({
        id: p.id,
        label: p.label,
        requiresKey: p.requiresKey,
        configured: p.configured(),
        envVar: p.envVar,
        note: p.note,
      }),
    );
    const envDefault = process.env.MARKET_DATA_PROVIDER;
    const envMatch = MARKET_DATA_PROVIDERS.find(
      (p: MarketDataProvider) => p.id === envDefault && p.configured(),
    );
    const configuredDefault = MARKET_DATA_PROVIDERS.find(
      (p: MarketDataProvider) => p.configured(),
    );
    return {
      items,
      defaultProvider: envMatch?.id ?? configuredDefault?.id ?? 'yahoo',
      universe: VALIDATION_UNIVERSE,
      benchmarkSymbols: BENCHMARK_SYMBOLS,
    };
  }

  resolveProvider(requested?: string): MarketDataProvider {
    if (requested && requested !== 'auto') {
      const found = MARKET_DATA_PROVIDERS.find(
        (p: MarketDataProvider) => p.id === requested,
      );
      if (!found) {
        throw new BadRequestException(`未知的数据源：${requested}`);
      }
      if (!found.configured()) {
        throw new BadRequestException(
          `数据源 ${found.label} 未配置：请在服务端环境变量 ${found.envVar} 中设置 API Key`,
        );
      }
      return found;
    }
    const envDefault = process.env.MARKET_DATA_PROVIDER;
    const preferred = MARKET_DATA_PROVIDERS.find(
      (p: MarketDataProvider) => p.id === envDefault && p.configured(),
    );
    if (preferred) return preferred;
    const firstConfigured = MARKET_DATA_PROVIDERS.find((p: MarketDataProvider) =>
      p.configured(),
    );
    if (!firstConfigured) {
      throw new BadRequestException('没有可用的行情数据源，请配置 API Key 或使用 CSV 导入');
    }
    return firstConfigured;
  }

  private async throttle(providerId: string): Promise<void> {
    const delay = THROTTLE_MS[providerId] ?? 500;
    const last = this.lastCallByProvider.get(providerId) ?? 0;
    const wait = delay - (Date.now() - last);
    if (wait > 0) await sleep(wait);
    this.lastCallByProvider.set(providerId, Date.now());
  }

  private async withRetry(
    provider: MarketDataProvider,
    symbol: string,
    startDate: string,
    endDate: string,
  ): Promise<ProviderFetchResult> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.throttle(provider.id);
        return await provider.fetchDaily(symbol, startDate, endDate);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const message = lastError.message;
        const retryable =
          !message.includes('401') &&
          !message.includes('403') &&
          !message.includes('未配置') &&
          !message.includes('格式异常');
        if (!retryable || attempt === 2) break;
        await sleep(1000 * (attempt + 1));
      }
    }
    throw lastError ?? new Error('行情下载失败');
  }

  async download(
    input: DownloadMarketDataRequest,
  ): Promise<DownloadMarketDataResponse> {
    const symbol = normalizeSymbol(input.symbol);
    const provider = this.resolveProvider(input.provider);
    const endDate = input.endDate ?? todayUtc();
    let startDate = input.startDate ?? '2018-01-01';
    if (input.incremental) {
      const meta = await this.dataImportService.getMeta(symbol);
      if (meta?.lastDate) {
        startDate = addDays(meta.lastDate, 1);
      }
    }
    if (startDate > endDate) {
      const meta = await this.dataImportService.getMeta(symbol);
      const known = await this.dataImportService.listSymbols();
      return {
        symbol,
        provider: provider.id,
        inserted: 0,
        updated: 0,
        total: known.find((item) => item.symbol === symbol)?.barCount ?? 0,
        firstDate: meta?.lastDate ?? '',
        lastDate: meta?.lastDate ?? '',
        checksum: meta?.checksum ?? '',
        adjustmentMethod: meta?.adjustmentMethod ?? 'raw',
        invalidRows: 0,
        warnings: ['本地数据已覆盖到所选结束日期，无需增量更新'],
      };
    }

    let result: ProviderFetchResult;
    try {
      result = await this.withRetry(provider, symbol, startDate, endDate);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.dataImportService.recordMetaError(symbol, message);
      throw new BadRequestException(message);
    }

    const deduped = new Map<string, ProviderBar>();
    let invalidRows = 0;
    for (const bar of result.bars) {
      if (bar.date < startDate || bar.date > endDate) continue;
      if (!isValidOhlc(bar)) {
        invalidRows += 1;
        continue;
      }
      deduped.set(bar.date, bar);
    }
    const bars = Array.from(deduped.values()).sort((a: ProviderBar, b: ProviderBar) =>
      a.date < b.date ? -1 : 1,
    );
    if (bars.length === 0) {
      if (input.incremental) {
        const meta = await this.dataImportService.getMeta(symbol);
        const known = await this.dataImportService.listSymbols();
        return {
          symbol,
          provider: provider.id,
          inserted: 0,
          updated: 0,
          total: known.find((item) => item.symbol === symbol)?.barCount ?? 0,
          firstDate: meta?.lastDate ?? '',
          lastDate: meta?.lastDate ?? '',
          checksum: meta?.checksum ?? '',
          adjustmentMethod: meta?.adjustmentMethod ?? 'raw',
          invalidRows,
          warnings: [`本地数据已是最新（最后日期 ${meta?.lastDate ?? '未知'}）`],
        };
      }
      const message = `${provider.label} 未返回 ${symbol} 在 ${startDate} ~ ${endDate} 的日线数据`;
      await this.dataImportService.recordMetaError(symbol, message);
      throw new BadRequestException(message);
    }

    const mappedBars = bars.map((b: ProviderBar) => ({
      tradeDate: b.date,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
      adjustedClose: b.adjustedClose,
      splitFactor: b.splitFactor ?? 0,
      dividend: b.dividend ?? 0,
    }));
    await this.dataImportService.upsertBars(symbol, mappedBars, {
      source: provider.id,
      adjustmentMethod: result.adjustmentMethod,
    });
    const checksum = checksumBars(mappedBars);
    await this.dataImportService.refreshMetaFromData(
      symbol,
      provider.id,
      result.adjustmentMethod,
      checksum,
    );

    const symbols = await this.dataImportService.listSymbols();
    const summary = symbols.find((s) => s.symbol === symbol);
    const warnings: string[] = [...result.warnings];
    if (invalidRows > 0) {
      warnings.push(`已跳过 ${invalidRows} 条 OHLC 关系异常的记录`);
    }
    if (result.adjustmentMethod === 'raw') {
      warnings.push('当前数据源仅提供未复权价格，拆股/分红可能导致价格跳变');
    }
    const lastDate = bars[bars.length - 1].date;
    if (lastDate < addDays(endDate, -7)) {
      warnings.push(`数据源最新可用日期为 ${lastDate}，可能尚未包含最近交易日`);
    }
    return {
      symbol,
      provider: provider.id,
      inserted: bars.length,
      updated: 0,
      total: summary?.barCount ?? bars.length,
      firstDate: bars[0].date,
      lastDate,
      checksum,
      adjustmentMethod: result.adjustmentMethod,
      invalidRows,
      warnings,
    };
  }

  async downloadBatch(input: BatchDownloadRequest): Promise<BatchDownloadResponse> {
    const symbols = Array.from(
      new Set(input.symbols.map((s: string) => normalizeSymbol(s))),
    );
    if (symbols.length === 0) {
      throw new BadRequestException('请至少选择一个标的');
    }
    if (symbols.length > 25) {
      throw new BadRequestException('单次批量下载最多 25 个标的');
    }
    const results: DownloadMarketDataResponse[] = [];
    const errors: { symbol: string; message: string }[] = [];
    for (const symbol of symbols) {
      try {
        const result = await this.download({
          symbol,
          startDate: input.startDate,
          endDate: input.endDate,
          provider: input.provider,
          incremental: input.incremental,
        });
        results.push(result);
      } catch (error) {
        errors.push({
          symbol,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { results, errors };
  }

  async searchSymbols(query: string): Promise<SymbolSearchResponse> {
    const keyword = (query ?? '').trim().toUpperCase();
    const items: SymbolSearchItem[] = SYMBOL_DIRECTORY.filter(
      (item: SymbolSearchItem) =>
        keyword === '' ||
        item.symbol.startsWith(keyword) ||
        item.name.toUpperCase().includes(keyword),
    );
    const localSymbols = await this.dataImportService.listSymbols();
    for (const local of localSymbols) {
      if (items.some((i: SymbolSearchItem) => i.symbol === local.symbol)) continue;
      if (keyword !== '' && !local.symbol.startsWith(keyword)) continue;
      items.push({
        symbol: local.symbol,
        name: local.isSynthetic ? 'Synthetic Data — For Functional Testing Only' : '本地已导入标的',
        exchange: local.dataSource,
        source: 'local',
      });
    }
    return { items: items.slice(0, 30) };
  }

  async completeness(symbol: string): Promise<CompletenessReport> {
    return this.dataImportService.completeness(normalizeSymbol(symbol));
  }
}
