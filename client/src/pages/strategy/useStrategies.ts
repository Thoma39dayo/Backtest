import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateStrategyRequest,
  Strategy,
  StrategyListResponse,
  UpdateStrategyRequest,
} from '@shared/api.interface';
import { strategyApi } from '@client/src/api/index';

export const STRATEGIES_QUERY_KEY = ['strategies'] as const;

export interface UpdateStrategyArgs {
  id: string;
  dto: UpdateStrategyRequest;
}

export function useStrategiesQuery() {
  return useQuery<Strategy[]>({
    queryKey: STRATEGIES_QUERY_KEY,
    queryFn: async (): Promise<Strategy[]> => {
      const response: StrategyListResponse =
        await strategyApi.listStrategies();
      return response.items;
    },
  });
}

export function useUpdateStrategy() {
  const queryClient = useQueryClient();
  return useMutation<Strategy, Error, UpdateStrategyArgs>({
    mutationFn: async ({ id, dto }: UpdateStrategyArgs): Promise<Strategy> =>
      strategyApi.updateStrategy(id, dto),
    retry: false,
    onSuccess: async (updated: Strategy): Promise<void> => {
      queryClient.setQueryData<Strategy[]>(
        STRATEGIES_QUERY_KEY,
        (previous: Strategy[] | undefined): Strategy[] => {
          const list: Strategy[] = previous ?? [];
          return list.map((item: Strategy): Strategy =>
            item.id === updated.id ? updated : item,
          );
        },
      );
      await queryClient.invalidateQueries({ queryKey: STRATEGIES_QUERY_KEY });
    },
  });
}

export function useCreateStrategy() {
  const queryClient = useQueryClient();
  return useMutation<Strategy, Error, CreateStrategyRequest>({
    mutationFn: async (dto: CreateStrategyRequest): Promise<Strategy> =>
      strategyApi.createStrategy(dto),
    retry: false,
    onSuccess: async (created: Strategy): Promise<void> => {
      queryClient.setQueryData<Strategy[]>(
        STRATEGIES_QUERY_KEY,
        (previous: Strategy[] | undefined): Strategy[] => {
          const list: Strategy[] = previous ?? [];
          if (list.some((item: Strategy): boolean => item.id === created.id)) {
            return list;
          }
          return [...list, created];
        },
      );
      await queryClient.invalidateQueries({ queryKey: STRATEGIES_QUERY_KEY });
    },
  });
}

export function useDeleteStrategy() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: true }, Error, string>({
    mutationFn: async (id: string): Promise<{ ok: true }> => {
      const result: { ok: true } = await strategyApi.deleteStrategy(id);
      queryClient.setQueryData<Strategy[]>(
        STRATEGIES_QUERY_KEY,
        (previous: Strategy[] | undefined): Strategy[] => {
          const list: Strategy[] = previous ?? [];
          return list.filter((item: Strategy): boolean => item.id !== id);
        },
      );
      return result;
    },
    retry: false,
    onSuccess: async (): Promise<void> => {
      await queryClient.invalidateQueries({ queryKey: STRATEGIES_QUERY_KEY });
    },
  });
}
