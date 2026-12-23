import type {
  BatchDownloadRequest,
  BatchDownloadResponse,
  CompletenessReport,
  DownloadMarketDataRequest,
  DownloadMarketDataResponse,
  MarketDataProviderListResponse,
  SymbolSearchResponse,
} from '@shared/api.interface';
import { apiGet, apiPost } from '@client/src/lib/http';

export function listProviders(): Promise<MarketDataProviderListResponse> {
  return apiGet<MarketDataProviderListResponse>('/api/market-data/providers');
}

export function searchSymbols(keyword: string): Promise<SymbolSearchResponse> {
  return apiGet<SymbolSearchResponse>(
    `/api/market-data/search?q=${encodeURIComponent(keyword)}`,
  );
}

export function getCompleteness(symbol: string): Promise<CompletenessReport> {
  return apiGet<CompletenessReport>(
    `/api/market-data/completeness/${encodeURIComponent(symbol)}`,
  );
}

export function downloadMarketData(
  dto: DownloadMarketDataRequest,
): Promise<DownloadMarketDataResponse> {
  return apiPost<DownloadMarketDataResponse>('/api/market-data/download', dto);
}

export function downloadMarketDataBatch(
  dto: BatchDownloadRequest,
): Promise<BatchDownloadResponse> {
  return apiPost<BatchDownloadResponse>(
    '/api/market-data/download-batch',
    dto,
  );
}
