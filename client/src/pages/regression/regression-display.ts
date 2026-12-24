import {
  REGRESSION_WINDOW_MODE_LABELS,
  type MetricValue,
} from '@shared/api.interface';

export interface RegressionStatusMeta {
  label: string;
  className: string;
}

export function getRegressionStatusMeta(status: string): RegressionStatusMeta {
  if (status === 'completed') {
    return {
      label: '已完成',
      className: 'border-status-gain/40 bg-status-gain/10 text-status-gain',
    };
  }
  if (status === 'failed') {
    return {
      label: '失败',
      className: 'border-status-loss/40 bg-status-loss/10 text-status-loss',
    };
  }
  return {
    label: status === 'running' ? '计算中' : status,
    className: 'border-border bg-muted text-muted-foreground',
  };
}

export function fmtDateTime(value: string): string {
  const text: string = value.slice(0, 16).replace('T', ' ');
  return text.length > 0 ? text : '—';
}

export function formatMetricValue(value: MetricValue, digits = 2): string {
  if (value === null) return 'N/A';
  if (value === 'Infinity') return '∞';
  return Number.isFinite(value) ? value.toFixed(digits) : 'N/A';
}

export function formatRMultiple(value: number): string {
  return `${value.toFixed(2)}R`;
}

export function getWindowModeLabel(mode: string): string {
  const labels: Record<string, string> = REGRESSION_WINDOW_MODE_LABELS;
  return labels[mode] ?? mode;
}

export function getSampleLabel(sample: string): string {
  if (sample === 'in_sample') return '样本内';
  if (sample === 'out_of_sample') return '样本外';
  return sample;
}
