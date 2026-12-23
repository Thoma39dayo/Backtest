export function fmtPct(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

export function fmtSignedPct(value: number, digits = 2): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

export function fmtMoney(value: number, digits = 2): string {
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function fmtNumber(value: number, digits = 2): string {
  return value.toFixed(digits);
}

export function fmtDate(value: string): string {
  return value.slice(0, 10);
}
