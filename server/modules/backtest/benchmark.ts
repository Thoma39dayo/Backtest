// A missing endpoint must never silently shorten the comparison period.
export function endpointReturn(
  prices: ReadonlyMap<string, number>,
  start: string,
  end: string,
): number | null {
  const first = prices.get(start);
  const last = prices.get(end);
  if (
    start >= end ||
    !first ||
    !last ||
    first <= 0 ||
    last <= 0 ||
    !Number.isFinite(first) ||
    !Number.isFinite(last)
  )
    return null;
  return Math.round((last / first - 1) * 10000) / 100;
}
