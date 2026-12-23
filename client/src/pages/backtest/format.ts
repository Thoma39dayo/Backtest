export function pnlToneClass(value: number): string {
  if (value > 0) return 'text-status-gain';
  if (value < 0) return 'text-status-loss';
  return 'text-foreground';
}
