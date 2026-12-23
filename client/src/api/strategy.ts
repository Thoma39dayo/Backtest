import type {
  CreateStrategyRequest,
  Strategy,
  StrategyListResponse,
  UpdateStrategyRequest,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPatch, apiPost } from '@client/src/lib/http';

export function listStrategies(): Promise<StrategyListResponse> {
  return apiGet<StrategyListResponse>('/api/strategies');
}

export function getStrategy(id: string): Promise<Strategy> {
  return apiGet<Strategy>(`/api/strategies/${id}`);
}

export function createStrategy(dto: CreateStrategyRequest): Promise<Strategy> {
  return apiPost<Strategy>('/api/strategies', dto);
}

export function updateStrategy(
  id: string,
  dto: UpdateStrategyRequest,
): Promise<Strategy> {
  return apiPatch<Strategy>(`/api/strategies/${id}`, dto);
}

export function deleteStrategy(id: string): Promise<{ ok: true }> {
  return apiDelete<{ ok: true }>(`/api/strategies/${id}`);
}
