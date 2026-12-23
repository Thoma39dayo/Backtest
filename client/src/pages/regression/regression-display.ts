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
    label: status,
    className: 'border-border bg-muted text-muted-foreground',
  };
}

export function fmtDateTime(value: string): string {
  const text: string = value.slice(0, 16).replace('T', ' ');
  return text.length > 0 ? text : '—';
}
