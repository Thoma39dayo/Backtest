import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ImportPriceDataRequest,
  ImportPriceDataResponse,
  SymbolListResponse,
} from '@shared/api.interface';
import { dataApi } from '@client/src/api/index';

export const SYMBOLS_QUERY_KEY: string[] = ['data-symbols'];

export interface DeleteSymbolResult {
  symbol: string;
  deleted: number;
}

export function useSymbols() {
  return useQuery<SymbolListResponse>({
    queryKey: SYMBOLS_QUERY_KEY,
    queryFn: (): Promise<SymbolListResponse> => dataApi.listSymbols(),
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
      await queryClient.invalidateQueries({ queryKey: SYMBOLS_QUERY_KEY });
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
      await queryClient.invalidateQueries({ queryKey: SYMBOLS_QUERY_KEY });
    },
  });
}
