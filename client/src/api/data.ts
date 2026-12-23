import type {
  ImportPriceDataRequest,
  ImportPriceDataResponse,
  SymbolListResponse,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPost } from '@client/src/lib/http';

export function listSymbols(): Promise<SymbolListResponse> {
  return apiGet<SymbolListResponse>('/api/data/symbols');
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
