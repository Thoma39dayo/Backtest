import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { extractErrorMessage } from '@client/src/lib/api-error';

function assertNotForbidden(status: number, data: unknown): void {
  if (status === 403) {
    throw new Error(
      extractErrorMessage({ response: { data } }, '无权限访问该资源'),
    );
  }
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await axiosForBackend.get<T>(url);
  assertNotForbidden(res.status, res.data);
  return res.data;
}

export async function apiPost<T>(url: string, body: unknown): Promise<T> {
  const res = await axiosForBackend.post<T>(url, body);
  assertNotForbidden(res.status, res.data);
  return res.data;
}

export async function apiPatch<T>(url: string, body: unknown): Promise<T> {
  const res = await axiosForBackend.patch<T>(url, body);
  assertNotForbidden(res.status, res.data);
  return res.data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const res = await axiosForBackend.delete<T>(url);
  assertNotForbidden(res.status, res.data);
  return res.data;
}
