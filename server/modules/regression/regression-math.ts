import type { MetricValue, RegressionSummary, RegressionWindowMode } from '@shared/api.interface';

export const MAX_RESULTS = 512;

export interface WindowSpec {
  startIdx: number;
  endIdx: number;
  sample: 'in_sample' | 'out_of_sample';
}
export function buildWindows(
  barCount: number,
  windowDays: number,
  stepDays: number,
  mode: RegressionWindowMode,
): WindowSpec[] {
  if (
    !Number.isInteger(stepDays) ||
    stepDays < 1 ||
    !Number.isInteger(windowDays) ||
    windowDays < 2
  )
    throw new RangeError('Invalid window or step');
  if (mode === 'walk_forward' && stepDays < 2)
    throw new RangeError('Out-of-sample periods require two sessions');
  const out: WindowSpec[] = [];
  if (mode === 'rolling') {
    for (let start = 0; start + windowDays - 1 < barCount; start += stepDays) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
    }
  } else if (mode === 'non_overlapping') {
    for (let start = 0; start + windowDays - 1 < barCount; start += windowDays) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
    }
  } else if (mode === 'expanding') {
    for (let end = windowDays - 1; end < barCount; end += stepDays) {
      out.push({ startIdx: 0, endIdx: end, sample: 'in_sample' });
    }
  } else {
    const outLen = Math.max(1, stepDays);
    for (let start = 0; start + windowDays + outLen - 1 < barCount; start += outLen) {
      out.push({
        startIdx: start,
        endIdx: start + windowDays - 1,
        sample: 'in_sample',
      });
      out.push({
        startIdx: start + windowDays,
        endIdx: start + windowDays + outLen - 1,
        sample: 'out_of_sample',
      });
    }
  }
  return out;
}

export interface Observation extends WindowSpec {
  returnPct: number;
  sharpe: MetricValue;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
function average(values: number[]): number | null {
  return values.length ? round(values.reduce((sum, n) => sum + n, 0) / values.length) : null;
}

export function summarize(windows: Observation[], mode: RegressionWindowMode): RegressionSummary {
  const forward = mode === 'walk_forward';
  const test = windows.filter((w) => w.sample === 'out_of_sample');
  const train = windows.filter((w) => w.sample === 'in_sample');
  const selected = (forward ? test : [...windows]).sort((a, b) => a.startIdx - b.startIdx);
  if (
    !selected.length ||
    windows.some((w) => !Number.isFinite(w.returnPct) || w.endIdx <= w.startIdx)
  ) {
    throw new RangeError('Invalid or empty regression sample');
  }
  const overlapping = selected.some((w, i) => i > 0 && w.startIdx <= selected[i - 1].endIdx);
  const contiguous = selected.every((w, i) => i === 0 || w.startIdx === selected[i - 1].endIdx + 1);
  if (forward && !contiguous) throw new RangeError('Out-of-sample windows must be consecutive');
  const values = selected.map((w) => w.returnPct).sort((a, b) => a - b);
  const n = values.length;
  const median = (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
  const growth = contiguous ? selected.reduce((acc, w) => acc * (1 + w.returnPct / 100), 1) : null;
  if (growth !== null && !Number.isFinite(growth))
    throw new RangeError('Non-finite cumulative return');
  return {
    windowCount: n,
    overlapping,
    avgWindowReturnPct: average(values)!,
    medianWindowReturnPct: round(median),
    compoundedReturnPct: growth === null ? null : round((growth - 1) * 100),
    positiveWindowRate: round((100 * values.filter((v) => v > 0).length) / n),
    avgWindowSharpeRatio: average(
      selected
        .map((w) => w.sharpe)
        .filter((s): s is number => typeof s === 'number' && Number.isFinite(s)),
    ),
    inSampleAvgReturnPct: average(train.map((w) => w.returnPct)),
    outOfSampleAvgReturnPct: average(test.map((w) => w.returnPct)),
    note: forward
      ? '汇总只使用连续样本外窗口。样本内窗口仅供参考。每个窗口独立开仓，期末平仓。'
      : overlapping
        ? '窗口重叠，无法串联计算复利。'
        : !contiguous
          ? '窗口之间有未覆盖的交易日，不计算复利。'
          : '窗口连续且互不重叠，按各窗口独立回测收益计算复利。',
  };
}
