import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import type {
  BatchDownloadRequest,
  BatchDownloadResponse,
  CompletenessReport,
  DownloadMarketDataRequest,
  DownloadMarketDataResponse,
  ImportPriceDataRequest,
  ImportPriceDataResponse,
  MarketDataProviderListResponse,
  StoredPriceBar,
  SymbolListResponse,
  SymbolSearchResponse,
} from '@shared/api.interface';
import { dataApi, marketDataApi } from '@client/src/api/index';

export const SYMBOLS_QUERY_KEY: string[] = ['data-symbols'];
export const PROVIDERS_QUERY_KEY: string[] = ['market-data-providers'];
export const BARS_QUERY_KEY_ROOT: string[] = ['data-bars'];
export const COMPLETENESS_QUERY_KEY_ROOT: string[] = ['data-completeness'];

export interface StoredBarsResponse {
  items: StoredPriceBar[];
}

export interface DeleteSymbolResult {
  symbol: string;
  deleted: number;
}

export const symbolSearchQueryKey = (keyword: string): string[] => [
  'symbol-search',
  keyword,
];

export const barsQueryKey = (
  symbol: string,
  startDate?: string,
  endDate?: string,
): string[] => [
  ...BARS_QUERY_KEY_ROOT,
  symbol,
  startDate ?? '',
  endDate ?? '',
];

export const completenessQueryKey = (symbol: string): string[] => [
  ...COMPLETENESS_QUERY_KEY_ROOT,
  symbol,
];

async function invalidateMarketDataQueries(
  queryClient: QueryClient,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: SYMBOLS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: BARS_QUERY_KEY_ROOT }),
    queryClient.invalidateQueries({ queryKey: COMPLETENESS_QUERY_KEY_ROOT }),
  ]);
}

export function useSymbols() {
  return useQuery<SymbolListResponse>({
    queryKey: SYMBOLS_QUERY_KEY,
    queryFn: (): Promise<SymbolListResponse> => dataApi.listSymbols(),
  });
}

export function useProvidersQuery() {
  return useQuery<MarketDataProviderListResponse>({
    queryKey: PROVIDERS_QUERY_KEY,
    queryFn: (): Promise<MarketDataProviderListResponse> =>
      marketDataApi.listProviders(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSymbolSearchQuery(keyword: string) {
  const trimmed: string = keyword.trim();
  return useQuery<SymbolSearchResponse>({
    queryKey: symbolSearchQueryKey(trimmed),
    queryFn: (): Promise<SymbolSearchResponse> =>
      marketDataApi.searchSymbols(trimmed),
    enabled: trimmed.length > 0,
  });
}

export function useCompletenessQuery(symbol: string | null) {
  const key: string = symbol ?? '';
  return useQuery<CompletenessReport>({
    queryKey: completenessQueryKey(key),
    queryFn: (): Promise<CompletenessReport> =>
      marketDataApi.getCompleteness(key),
    enabled: key.length > 0,
  });
}

export function useStoredBarsQuery(
  symbol: string | null,
  startDate?: string,
  endDate?: string,
) {
  const key: string = symbol ?? '';
  return useQuery<StoredBarsResponse>({
    queryKey: barsQueryKey(key, startDate, endDate),
    queryFn: (): Promise<StoredBarsResponse> =>
      dataApi.getStoredBars(key, startDate, endDate),
    enabled: key.length > 0,
  });
}

export function useImportPrices() {
  const queryClient = useQueryClient();
  return useMutation<ImportPriceDataResponse, unknown, ImportPriceDataRequest>({
    mutationFn: (
      payload: ImportPriceDataRequest,
    ): Promise<ImportPriceDataResponse> => dataApi.importPrices(payload),
    retry: false,
    onSuccess: async (): Promise<void> => {
      await invalidateMarketDataQueries(queryClient);
    },
  });
}

export function useDownloadMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    DownloadMarketDataResponse,
    unknown,
    DownloadMarketDataRequest
  >({
    mutationFn: (
      payload: DownloadMarketDataRequest,
    ): Promise<DownloadMarketDataResponse> =>
      marketDataApi.downloadMarketData(payload),
    retry: false,
    onSuccess: async (): Promise<void> => {
      await invalidateMarketDataQueries(queryClient);
    },
  });
}

export function useBatchDownloadMutation() {
  const queryClient = useQueryClient();
  return useMutation<BatchDownloadResponse, unknown, BatchDownloadRequest>({
    mutationFn: (
      payload: BatchDownloadRequest,
    ): Promise<BatchDownloadResponse> =>
      marketDataApi.downloadMarketDataBatch(payload),
    retry: false,
    onSuccess: async (): Promise<void> => {
      await invalidateMarketDataQueries(queryClient);
    },
  });
}

export function useDeleteSymbol() {
  const queryClient = useQueryClient();
  return useMutation<DeleteSymbolResult, unknown, string>({
    mutationFn: (symbol: string): Promise<DeleteSymbolResult> =>
      dataApi.deleteSymbol(symbol),
    retry: false,
    onSuccess: async (): Promise<void> => {
      await invalidateMarketDataQueries(queryClient);
    },
  });
}

export const useDeleteSymbolMutation = useDeleteSymbol;
