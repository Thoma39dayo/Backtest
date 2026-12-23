import type { RegressionResultItem } from '@shared/api.interface';

export interface RegressionMetrics {
  windowCount: number;
  avgReturnPct: number;
  positiveRatioPct: number;
  avgSharpe: number;
  avgMaxDrawdownPct: number;
  maxSingleDrawdownPct: number;
}

export function computeRegressionMetrics(
  results: RegressionResultItem[],
): RegressionMetrics {
  const count: number = results.length;
  if (count === 0) {
    return {
      windowCount: 0,
      avgReturnPct: 0,
      positiveRatioPct: 0,
      avgSharpe: 0,
      avgMaxDrawdownPct: 0,
      maxSingleDrawdownPct: 0,
    };
  }

  let returnSum: number = 0;
  let positiveCount: number = 0;
  let sharpeSum: number = 0;
  let drawdownSum: number = 0;
  let maxSingleDrawdown: number = 0;

  results.forEach((item: RegressionResultItem): void => {
    returnSum += item.totalReturnPct;
    if (item.totalReturnPct > 0) {
      positiveCount += 1;
    }
    sharpeSum += item.sharpeRatio;
    drawdownSum += item.maxDrawdownPct;
    if (item.maxDrawdownPct > maxSingleDrawdown) {
      maxSingleDrawdown = item.maxDrawdownPct;
    }
  });

  return {
    windowCount: count,
    avgReturnPct: returnSum / count,
    positiveRatioPct: (positiveCount / count) * 100,
    avgSharpe: sharpeSum / count,
    avgMaxDrawdownPct: drawdownSum / count,
    maxSingleDrawdownPct: maxSingleDrawdown,
  };
}
