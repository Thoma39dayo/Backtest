import { useMutation, useQuery } from '@tanstack/react-query';
import type {
  CompareBenchmarksRequest,
  CompareBenchmarksResponse,
  Strategy,
  StrategyListResponse,
  SymbolListResponse,
  SymbolSummary,
} from '@shared/api.interface';
import { analysisApi, dataApi, strategyApi } from '@client/src/api/index';

export const COMPARE_STRATEGIES_QUERY_KEY = ['compare-strategies'] as const;
export const COMPARE_SYMBOLS_QUERY_KEY = ['compare-symbols'] as const;

export function useCompareStrategiesQuery() {
  return useQuery<Strategy[]>({
    queryKey: COMPARE_STRATEGIES_QUERY_KEY,
    queryFn: async (): Promise<Strategy[]> => {
      const response: StrategyListResponse = await strategyApi.listStrategies();
      return response.items;
    },
  });
}

export function useCompareSymbolsQuery() {
  return useQuery<SymbolSummary[]>({
    queryKey: COMPARE_SYMBOLS_QUERY_KEY,
    queryFn: async (): Promise<SymbolSummary[]> => {
      const response: SymbolListResponse = await dataApi.listSymbols();
      return response.items;
    },
  });
}

export function useCompareBenchmarksMutation() {
  return useMutation<
    CompareBenchmarksResponse,
    Error,
    CompareBenchmarksRequest
  >({
    mutationFn: async (
      dto: CompareBenchmarksRequest,
    ): Promise<CompareBenchmarksResponse> =>
      analysisApi.compareBenchmarks(dto),
    retry: false,
  });
}
