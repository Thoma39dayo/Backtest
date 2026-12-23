import {
  EXIT_REASON_LABELS,
  TRADE_DIRECTION_LABELS,
  type BacktestTrade,
  type TradeDirection,
} from '@shared/api.interface';
import { fmtMoney } from '@client/src/lib/format';

export function directionLabel(direction: TradeDirection): string {
  return TRADE_DIRECTION_LABELS[direction];
}

export function directionBadgeClass(direction: TradeDirection): string {
  return direction === 'LONG'
    ? 'border-status-gain/40 bg-status-gain/10 text-status-gain'
    : 'border-status-loss/40 bg-status-loss/10 text-status-loss';
}

export function exitReasonLabel(reason: string): string {
  const labels: Record<string, string> = EXIT_REASON_LABELS as Record<
    string,
    string
  >;
  return labels[reason] ?? reason;
}

export function pnlToneClass(value: number): string {
  if (value > 0) return 'text-status-gain';
  if (value < 0) return 'text-status-loss';
  return 'text-foreground';
}

export function fmtSignedMoney(value: number): string {
  const abs: string = fmtMoney(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

export function fmtRMultiple(rMultiple: number): string {
  return `${rMultiple.toFixed(2)}R`;
}

export function rStampClass(trade: BacktestTrade): string {
  const classes: string[] = ['r-stamp'];
  if (trade.rMultiple > 3) classes.push('r-stamp-big');
  if (trade.pnl < 0) classes.push('r-stamp-loss');
  return classes.join(' ');
}

export function statusLabel(status: string): string {
  if (status === 'completed') return '已完成';
  if (status === 'failed') return '失败';
  return status;
}

export function statusBadgeClass(status: string): string {
  if (status === 'completed') {
    return 'border-primary/30 bg-accent text-primary';
  }
  if (status === 'failed') {
    return 'border-destructive/40 bg-destructive/10 text-destructive';
  }
  return 'border-border bg-muted text-muted-foreground';
}
