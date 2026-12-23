import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateRegressionRequest,
  RegressionListResponse,
  RegressionRunDetail,
  RegressionRunSummary,
  Strategy,
  StrategyListResponse,
  SymbolListResponse,
  SymbolSummary,
} from '@shared/api.interface';
import { dataApi, regressionApi, strategyApi } from '@client/src/api/index';

export const STRATEGIES_QUERY_KEY = ['strategies'] as const;
export const SYMBOLS_QUERY_KEY = ['data-symbols'] as const;
export const REGRESSIONS_QUERY_KEY = ['regressions'] as const;

export function regressionDetailQueryKey(
  id: string,
): readonly ['regression', string] {
  return ['regression', id] as const;
}

export function useStrategiesQuery() {
  return useQuery<Strategy[]>({
    queryKey: STRATEGIES_QUERY_KEY,
    queryFn: async (): Promise<Strategy[]> => {
      const response: StrategyListResponse = await strategyApi.listStrategies();
      return response.items;
    },
  });
}

export function useSymbolsQuery() {
  return useQuery<SymbolSummary[]>({
    queryKey: SYMBOLS_QUERY_KEY,
    queryFn: async (): Promise<SymbolSummary[]> => {
      const response: SymbolListResponse = await dataApi.listSymbols();
      return response.items;
    },
  });
}

export function useRegressionsQuery() {
  return useQuery<RegressionRunSummary[]>({
    queryKey: REGRESSIONS_QUERY_KEY,
    queryFn: async (): Promise<RegressionRunSummary[]> => {
      const response: RegressionListResponse =
        await regressionApi.listRegressions();
      return response.items;
    },
  });
}

export function useRegressionDetailQuery(id: string | null) {
  return useQuery<RegressionRunDetail>({
    queryKey: regressionDetailQueryKey(id ?? ''),
    enabled: id !== null,
    queryFn: async (): Promise<RegressionRunDetail> => {
      if (id === null) {
        throw new Error('缺少回归测试记录');
      }
      return regressionApi.getRegression(id);
    },
  });
}

export function useCreateRegressionMutation() {
  const queryClient = useQueryClient();
  return useMutation<RegressionRunDetail, Error, CreateRegressionRequest>({
    mutationFn: async (
      dto: CreateRegressionRequest,
    ): Promise<RegressionRunDetail> => regressionApi.createRegression(dto),
    retry: false,
    onSuccess: async (created: RegressionRunDetail): Promise<void> => {
      queryClient.setQueryData<RegressionRunDetail>(
        regressionDetailQueryKey(created.id),
        created,
      );
      await queryClient.invalidateQueries({ queryKey: REGRESSIONS_QUERY_KEY });
    },
  });
}

export function useDeleteRegressionMutation() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: true }, Error, string>({
    mutationFn: async (id: string): Promise<{ ok: true }> => {
      const result: { ok: true } = await regressionApi.deleteRegression(id);
      return result;
    },
    retry: false,
    onSuccess: async (_result: { ok: true }, id: string): Promise<void> => {
      queryClient.removeQueries({ queryKey: regressionDetailQueryKey(id) });
      await queryClient.invalidateQueries({ queryKey: REGRESSIONS_QUERY_KEY });
    },
  });
}
