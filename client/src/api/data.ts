import type {
  ImportPriceDataRequest,
  ImportPriceDataResponse,
  StoredPriceBar,
  SymbolListResponse,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPost } from '@client/src/lib/http';

export function listSymbols(): Promise<SymbolListResponse> {
  return apiGet<SymbolListResponse>('/api/data/symbols');
}

export function getStoredBars(
  symbol: string,
  startDate?: string,
  endDate?: string,
): Promise<{ items: StoredPriceBar[] }> {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  const query = params.toString();
  return apiGet<{ items: StoredPriceBar[] }>(
    `/api/data/bars/${encodeURIComponent(symbol)}${query ? `?${query}` : ''}`,
  );
}

export function importPrices(
  dto: ImportPriceDataRequest,
): Promise<ImportPriceDataResponse> {
  return apiPost<ImportPriceDataResponse>('/api/data/import', dto);
}

export function deleteSymbol(
  symbol: string,
): Promise<{ symbol: string; deleted: number }> {
  return apiDelete<{ symbol: string; deleted: number }>(
    `/api/data/symbols/${encodeURIComponent(symbol)}`,
  );
}
