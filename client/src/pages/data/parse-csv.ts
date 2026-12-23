import type { PriceBar } from '@shared/api.interface';

export interface ParsedCsvResult {
  rows: PriceBar[];
  symbolFromFile?: string;
  errors: string[];
}

const HEADER_ALIASES: Record<string, string> = {
  date: 'date',
  tradedate: 'date',
  open: 'open',
  high: 'high',
  low: 'low',
  close: 'close',
  volume: 'volume',
  symbol: 'symbol',
};

const REQUIRED_COLUMNS: string[] = [
  'date',
  'open',
  'high',
  'low',
  'close',
  'volume',
];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char: string = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

function cleanField(value: string): string {
  return value
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

function normalizeHeader(value: string): string {
  return cleanField(value)
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function isValidDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parts: string[] = value.split('-');
  const year: number = Number(parts[0]);
  const month: number = Number(parts[1]);
  const day: number = Number(parts[2]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function parseNumberField(value: string): number | null {
  if (value.length === 0) return null;
  const numeric: number = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

export function parseCsv(text: string): ParsedCsvResult {
  const errors: string[] = [];
  const rows: PriceBar[] = [];
  const withoutBom: string = text.replace(/^\uFEFF/, '');
  const rawLines: string[] = withoutBom.split(/\r?\n/);

  let headerIndex = -1;
  for (let i = 0; i < rawLines.length; i += 1) {
    if (rawLines[i].trim() !== '') {
      headerIndex = i;
      break;
    }
  }
  if (headerIndex === -1) {
    return { rows, errors: ['CSV 文件为空，未找到表头与数据'] };
  }

  const headerFields: string[] = parseLine(rawLines[headerIndex]).map(cleanField);
  const columnIndex: Record<string, number> = {};
  headerFields.forEach((field: string, index: number) => {
    const canonical: string | undefined = HEADER_ALIASES[normalizeHeader(field)];
    if (canonical !== undefined && columnIndex[canonical] === undefined) {
      columnIndex[canonical] = index;
    }
  });

  const missingColumns: string[] = REQUIRED_COLUMNS.filter(
    (column: string) => columnIndex[column] === undefined,
  );
  if (missingColumns.length > 0) {
    return {
      rows,
      errors: [`表头缺少必需列：${missingColumns.join('、')}`],
    };
  }

  const hasSymbolColumn: boolean = columnIndex.symbol !== undefined;
  let symbolFromFile: string | undefined;
  let symbolConflict = false;

  const readField = (fields: string[], column: string): string => {
    const index: number | undefined = columnIndex[column];
    if (index === undefined || index >= fields.length) return '';
    return fields[index];
  };

  for (let i = headerIndex + 1; i < rawLines.length; i += 1) {
    const rawLine: string = rawLines[i];
    if (rawLine.trim() === '') continue;

    const lineNumber: number = i + 1;
    const fields: string[] = parseLine(rawLine).map(cleanField);
    const rowErrors: string[] = [];

    const tradeDate: string = readField(fields, 'date');
    if (!isValidDate(tradeDate)) {
      rowErrors.push(`日期「${tradeDate || '空'}」不符合 YYYY-MM-DD 格式`);
    }

    const openValue: number | null = parseNumberField(readField(fields, 'open'));
    const highValue: number | null = parseNumberField(readField(fields, 'high'));
    const lowValue: number | null = parseNumberField(readField(fields, 'low'));
    const closeValue: number | null = parseNumberField(readField(fields, 'close'));
    const volumeValue: number | null = parseNumberField(readField(fields, 'volume'));

    if (openValue === null) rowErrors.push('open 不是有效数字');
    if (highValue === null) rowErrors.push('high 不是有效数字');
    if (lowValue === null) rowErrors.push('low 不是有效数字');
    if (closeValue === null) rowErrors.push('close 不是有效数字');
    if (volumeValue === null) rowErrors.push('volume 不是有效数字');

    if (
      openValue !== null &&
      highValue !== null &&
      lowValue !== null &&
      closeValue !== null
    ) {
      if (openValue <= 0 || highValue <= 0 || lowValue <= 0 || closeValue <= 0) {
        rowErrors.push('价格必须大于 0');
      }
      if (highValue < lowValue) {
        rowErrors.push('最高价不能低于最低价');
      }
    }
    if (volumeValue !== null && volumeValue < 0) {
      rowErrors.push('成交量不能为负数');
    }

    if (hasSymbolColumn) {
      const rawSymbol: string = readField(fields, 'symbol').trim().toUpperCase();
      if (rawSymbol.length === 0) {
        rowErrors.push('symbol 为空');
      } else if (symbolFromFile === undefined) {
        symbolFromFile = rawSymbol;
      } else if (symbolFromFile !== rawSymbol) {
        symbolConflict = true;
        rowErrors.push(
          `symbol「${rawSymbol}」与文件内其他行「${symbolFromFile}」不一致`,
        );
      }
    }

    if (rowErrors.length > 0) {
      errors.push(`第 ${lineNumber} 行：${rowErrors.join('；')}`);
      continue;
    }
    if (
      openValue === null ||
      highValue === null ||
      lowValue === null ||
      closeValue === null ||
      volumeValue === null
    ) {
      continue;
    }

    rows.push({
      tradeDate,
      open: openValue,
      high: highValue,
      low: lowValue,
      close: closeValue,
      volume: volumeValue,
    });
  }

  if (symbolConflict) {
    return { rows: [], errors };
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push('CSV 中没有数据行');
  }

  const result: ParsedCsvResult = { rows, errors };
  if (symbolFromFile !== undefined) {
    result.symbolFromFile = symbolFromFile;
  }
  return result;
}
