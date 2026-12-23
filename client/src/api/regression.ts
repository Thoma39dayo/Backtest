import type {
  CreateRegressionRequest,
  RegressionListResponse,
  RegressionRunDetail,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPost } from '@client/src/lib/http';

export function listRegressions(): Promise<RegressionListResponse> {
  return apiGet<RegressionListResponse>('/api/regression/runs');
}

export function getRegression(id: string): Promise<RegressionRunDetail> {
  return apiGet<RegressionRunDetail>(`/api/regression/runs/${id}`);
}

export function createRegression(
  dto: CreateRegressionRequest,
): Promise<RegressionRunDetail> {
  return apiPost<RegressionRunDetail>('/api/regression/runs', dto);
}

export function deleteRegression(id: string): Promise<{ ok: true }> {
  return apiDelete<{ ok: true }>(`/api/regression/runs/${id}`);
}
