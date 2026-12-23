import type {
  CompareBenchmarksRequest,
  CompareBenchmarksResponse,
} from '@shared/api.interface';
import { apiPost } from '@client/src/lib/http';

export function compareBenchmarks(
  dto: CompareBenchmarksRequest,
): Promise<CompareBenchmarksResponse> {
  return apiPost<CompareBenchmarksResponse>('/api/analysis/compare', dto);
}
