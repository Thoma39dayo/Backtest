import type {
  BacktestListResponse,
  BacktestRunDetail,
  CreateBacktestRequest,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPost } from '@client/src/lib/http';

export function listBacktests(): Promise<BacktestListResponse> {
  return apiGet<BacktestListResponse>('/api/backtest/runs');
}

export function getBacktest(id: string): Promise<BacktestRunDetail> {
  return apiGet<BacktestRunDetail>(`/api/backtest/runs/${id}`);
}

export function createBacktest(
  dto: CreateBacktestRequest,
): Promise<BacktestRunDetail> {
  return apiPost<BacktestRunDetail>('/api/backtest/runs', dto);
}

export function deleteBacktest(id: string): Promise<{ ok: true }> {
  return apiDelete<{ ok: true }>(`/api/backtest/runs/${id}`);
}
