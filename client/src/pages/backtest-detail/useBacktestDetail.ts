import { useQuery } from '@tanstack/react-query';
import type { BacktestRunDetail } from '@shared/api.interface';
import { backtestApi } from '@client/src/api/index';

export function useBacktestDetail(id: string | undefined) {
  return useQuery<BacktestRunDetail, Error>({
    queryKey: ['backtest', id],
    queryFn: (): Promise<BacktestRunDetail> =>
      backtestApi.getBacktest(id ?? ''),
    enabled: Boolean(id),
  });
}
