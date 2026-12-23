export function extractErrorMessage(
  error: unknown,
  fallback = '操作失败，请稍后重试',
): string {
  if (typeof error === 'object' && error !== null) {
    const withResponse = error as { response?: { data?: unknown } };
    const data = withResponse.response?.data;
    if (data && typeof data === 'object') {
      const errObj = (data as Record<string, unknown>).error;
      if (errObj && typeof errObj === 'object') {
        const message = (errObj as Record<string, unknown>).message;
        if (typeof message === 'string' && message.length > 0) return message;
        const fieldErrors = (errObj as Record<string, unknown>).fieldErrors;
        if (fieldErrors && typeof fieldErrors === 'object') {
          const first = Object.values(fieldErrors as Record<string, unknown>)[0];
          if (Array.isArray(first) && typeof first[0] === 'string') return first[0];
        }
      }
    }
    const directMessage = (error as { message?: unknown }).message;
    if (typeof directMessage === 'string' && directMessage.length > 0) {
      return directMessage;
    }
  }
  return fallback;
}
