import type { MetricValue, RegressionResultItem } from '@shared/api.interface';

export interface RegressionMetrics {
  windowCount: number;
  avgReturnPct: number;
  medianReturnPct: number;
  compoundedReturnPct: number;
  positiveRatioPct: number;
  avgSharpe: number | null;
  avgMaxDrawdownPct: number;
  maxSingleDrawdownPct: number;
}

function isNumericMetric(value: MetricValue): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted: number[] = [...values].sort(
    (a: number, b: number): number => a - b,
  );
  const mid: number = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeRegressionMetrics(
  results: RegressionResultItem[],
): RegressionMetrics {
  const count: number = results.length;
  if (count === 0) {
    return {
      windowCount: 0,
      avgReturnPct: 0,
      medianReturnPct: 0,
      compoundedReturnPct: 0,
      positiveRatioPct: 0,
      avgSharpe: null,
      avgMaxDrawdownPct: 0,
      maxSingleDrawdownPct: 0,
    };
  }

  let returnSum: number = 0;
  let positiveCount: number = 0;
  let drawdownSum: number = 0;
  let maxSingleDrawdown: number = 0;
  let compoundedFactor: number = 1;
  const returns: number[] = [];

  results.forEach((item: RegressionResultItem): void => {
    returnSum += item.totalReturnPct;
    returns.push(item.totalReturnPct);
    compoundedFactor *= 1 + item.totalReturnPct / 100;
    if (item.totalReturnPct > 0) {
      positiveCount += 1;
    }
    drawdownSum += item.maxDrawdownPct;
    if (item.maxDrawdownPct > maxSingleDrawdown) {
      maxSingleDrawdown = item.maxDrawdownPct;
    }
  });

  const sharpeValues: number[] = results
    .map((item: RegressionResultItem): MetricValue => item.sharpeRatio)
    .filter((value: MetricValue): value is number => isNumericMetric(value));
  const avgSharpe: number | null =
    sharpeValues.length > 0
      ? sharpeValues.reduce(
          (sum: number, value: number): number => sum + value,
          0,
        ) / sharpeValues.length
      : null;

  return {
    windowCount: count,
    avgReturnPct: returnSum / count,
    medianReturnPct: medianOf(returns),
    compoundedReturnPct: (compoundedFactor - 1) * 100,
    positiveRatioPct: (positiveCount / count) * 100,
    avgSharpe,
    avgMaxDrawdownPct: drawdownSum / count,
    maxSingleDrawdownPct: maxSingleDrawdown,
  };
}
