import {
  EXECUTION_MODE_LABELS,
  LEGACY_ENGINE_VERSION,
  type ExecutionMode,
  type MetricValue,
} from '@shared/api.interface';
import { fmtNumber } from '@client/src/lib/format';

export function pnlToneClass(value: number): string {
  if (value > 0) return 'text-status-gain';
  if (value < 0) return 'text-status-loss';
  return 'text-foreground';
}

export function formatMetricValue(value: MetricValue, digits = 2): string {
  if (value === null) return 'N/A';
  if (value === 'Infinity') return '∞';
  return fmtNumber(value, digits);
}

export function engineVersionBadgeClass(engineVersion: string): string {
  if (engineVersion === LEGACY_ENGINE_VERSION) {
    return 'border-border bg-muted text-muted-foreground';
  }
  return 'border-primary/30 bg-accent text-primary';
}

export function executionModeBadgeClass(mode: ExecutionMode): string {
  if (mode === 'same_close') {
    return 'border-warning/50 bg-warning/10 text-warning';
  }
  return 'border-border bg-muted text-muted-foreground';
}

export function executionModeLabel(mode: ExecutionMode): string {
  return EXECUTION_MODE_LABELS[mode] ?? mode;
}

export function executionModeShortLabel(mode: ExecutionMode): string {
  if (mode === 'next_open') return '次日开盘';
  if (mode === 'same_close') return '当日收盘（前视）';
  return executionModeLabel(mode);
}
