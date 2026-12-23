import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BacktestListResponse,
  BacktestRunDetail,
  BacktestRunSummary,
  CreateBacktestRequest,
  Strategy,
  StrategyListResponse,
  SymbolListResponse,
  SymbolSummary,
} from '@shared/api.interface';
import { backtestApi, dataApi, strategyApi } from '@client/src/api/index';

export const STRATEGIES_QUERY_KEY: string[] = ['strategies'];
export const SYMBOLS_QUERY_KEY: string[] = ['data-symbols'];
export const BACKTESTS_QUERY_KEY: string[] = ['backtests'];

export function useStrategiesQuery() {
  return useQuery<Strategy[], Error>({
    queryKey: STRATEGIES_QUERY_KEY,
    queryFn: async (): Promise<Strategy[]> => {
      const response: StrategyListResponse = await strategyApi.listStrategies();
      return response.items;
    },
  });
}

export function useSymbolsQuery() {
  return useQuery<SymbolSummary[], Error>({
    queryKey: SYMBOLS_QUERY_KEY,
    queryFn: async (): Promise<SymbolSummary[]> => {
      const response: SymbolListResponse = await dataApi.listSymbols();
      return response.items;
    },
  });
}

export function useBacktestsQuery() {
  return useQuery<BacktestRunSummary[], Error>({
    queryKey: BACKTESTS_QUERY_KEY,
    queryFn: async (): Promise<BacktestRunSummary[]> => {
      const response: BacktestListResponse = await backtestApi.listBacktests();
      return response.items;
    },
  });
}

export function useCreateBacktest() {
  const queryClient = useQueryClient();
  return useMutation<BacktestRunDetail, Error, CreateBacktestRequest>({
    mutationFn: (dto: CreateBacktestRequest): Promise<BacktestRunDetail> =>
      backtestApi.createBacktest(dto),
    retry: false,
    onSuccess: async (): Promise<void> => {
      await queryClient.invalidateQueries({ queryKey: BACKTESTS_QUERY_KEY });
    },
  });
}

export function useDeleteBacktest() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: true }, Error, string>({
    mutationFn: (id: string): Promise<{ ok: true }> =>
      backtestApi.deleteBacktest(id),
    retry: false,
    onSuccess: async (_result: { ok: true }, id: string): Promise<void> => {
      queryClient.removeQueries({ queryKey: ['backtest', id] });
      await queryClient.invalidateQueries({ queryKey: BACKTESTS_QUERY_KEY });
    },
  });
}
