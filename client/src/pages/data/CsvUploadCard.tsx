import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Card } from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { logger } from '@lark-apaas/client-toolkit/logger';
import type {
  ImportPriceDataRequest,
  ImportPriceDataResponse,
} from '@shared/api.interface';
import { parseCsv, type ParsedCsvResult } from './parse-csv';
import { useImportPrices } from './useData';

const MAX_VISIBLE_ERRORS = 5;

const SAMPLE_CSV_HEADER = 'date,open,high,low,close,volume';
const SAMPLE_CSV_ROWS: string[] = [
  '2024-01-02,185.20,186.10,183.80,185.64,82488700',
  '2024-01-03,184.90,185.75,183.60,184.25,58414500',
  '2024-01-04,184.50,185.60,183.90,185.05,60234500',
];
const SAMPLE_CSV_PREVIEW: string = [SAMPLE_CSV_HEADER, ...SAMPLE_CSV_ROWS].join(
  '\n',
);
const SAMPLE_CSV_DOWNLOAD: string = `${SAMPLE_CSV_PREVIEW}\n`;

interface LastImportState {
  symbol: string;
  inserted: number;
  total: number;
}

const CsvUploadCard: React.FC = () => {
  const [symbolInput, setSymbolInput] = useState<string>('');
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedCsvResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastImport, setLastImport] = useState<LastImportState | null>(null);
  const [isReadingFile, setIsReadingFile] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importPrices = useImportPrices();

  const symbolFromFile: string | undefined = parsed?.symbolFromFile;
  const effectiveSymbol: string = symbolFromFile ?? symbolInput.trim().toUpperCase();

  const visibleErrors: string[] = parsed
    ? parsed.errors.slice(0, MAX_VISIBLE_ERRORS)
    : [];
  const hiddenErrorCount: number = parsed
    ? Math.max(parsed.errors.length - MAX_VISIBLE_ERRORS, 0)
    : 0;
  const errorAlertTitle: string =
    parsed && parsed.rows.length > 0
      ? '部分行数据未通过校验'
      : 'CSV 数据未通过校验';

  const handleChooseFile = (): void => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const input: HTMLInputElement = event.currentTarget;
    const file: File | undefined = input.files?.[0];
    if (!file) return;

    setFileError(null);
    setFormError(null);
    setImportError(null);
    setParsed(null);
    setSelectedFileName(file.name);
    setIsReadingFile(true);

    try {
      const text: string = await file.text();
      const result: ParsedCsvResult = parseCsv(text);
      setParsed(result);
    } catch (error: unknown) {
      logger.error('读取 CSV 文件失败', error);
      setFileError('读取文件失败，请重新选择 CSV 文件');
      setSelectedFileName('');
      setParsed(null);
    } finally {
      setIsReadingFile(false);
      input.value = '';
    }
  };

  const handleImport = (): void => {
    setFormError(null);
    setImportError(null);

    if (!parsed) {
      setFormError('请先选择要导入的 CSV 文件');
      return;
    }
    if (parsed.rows.length === 0) {
      setFormError(
        parsed.errors.length > 0
          ? 'CSV 中没有可导入的合法数据行，请修正后重试'
          : 'CSV 中没有数据行',
      );
      return;
    }
    if (effectiveSymbol.length === 0) {
      setFormError('请填写标的代码，或在 CSV 中提供 symbol 列');
      return;
    }

    const payload: ImportPriceDataRequest = {
      symbol: effectiveSymbol,
      rows: parsed.rows,
    };
    importPrices.mutate(payload, {
      onSuccess: (response: ImportPriceDataResponse): void => {
        toast.success(
          `已导入 ${response.symbol}：新增 ${response.inserted} 条，累计 ${response.total} 条`,
        );
        setLastImport({
          symbol: response.symbol,
          inserted: response.inserted,
          total: response.total,
        });
        setParsed(null);
        setSelectedFileName('');
        setFormError(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '导入失败，请稍后重试');
        setImportError(message);
        toast.error(message);
      },
    });
  };

  const handleDownloadTemplate = (): void => {
    const blob = new Blob([SAMPLE_CSV_DOWNLOAD], {
      type: 'text/csv;charset=utf-8;',
    });
    const url: string = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sample-price-data.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section id="csv-upload" className="scroll-mt-20">
      <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">导入 CSV 行情</h2>
          <p className="text-sm text-muted-foreground">
            上传包含日期与 OHLCV 的 CSV 文件，校验通过后写入该标的的历史行情
          </p>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border bg-background px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-accent">
              <div className="flex size-10 items-center justify-center rounded-full bg-accent text-primary">
                <Upload className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {selectedFileName
                    ? `已选择：${selectedFileName}`
                    : '选择 CSV 文件上传行情数据'}
                </p>
                <p className="text-xs text-muted-foreground">
                  支持 .csv 文本文件，需包含 date、open、high、low、close、volume 列
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleChooseFile}
                disabled={isReadingFile}
              >
                {isReadingFile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {selectedFileName ? '重新选择文件' : '选择 CSV 文件'}
              </Button>
            </div>

            {fileError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>文件解析失败</AlertTitle>
                <AlertDescription>{fileError}</AlertDescription>
              </Alert>
            ) : null}

            {parsed ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-status-gain">
                    <CheckCircle2 className="h-4 w-4" />
                    <span className="tnum">{parsed.rows.length}</span> 行合法数据
                  </span>
                  {parsed.errors.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-status-loss">
                      <AlertTriangle className="h-4 w-4" />
                      <span className="tnum">{parsed.errors.length}</span> 行未通过校验
                    </span>
                  ) : null}
                  {parsed.symbolFromFile ? (
                    <span className="text-muted-foreground">
                      文件内标的：
                      <span className="tnum font-medium text-foreground">
                        {parsed.symbolFromFile}
                      </span>
                    </span>
                  ) : null}
                </div>

                {parsed.errors.length > 0 ? (
                  <Alert variant="destructive" className="rounded-md">
                    <AlertTriangle />
                    <AlertTitle>{errorAlertTitle}</AlertTitle>
                    <AlertDescription>
                      <ul className="list-disc space-y-0.5 pl-4">
                        {visibleErrors.map((message: string, index: number) => (
                          <li key={`${index}-${message}`}>{message}</li>
                        ))}
                      </ul>
                      {hiddenErrorCount > 0 ? (
                        <p>另有 {hiddenErrorCount} 条错误未显示。</p>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="symbol-input">标的代码</Label>
              <Input
                id="symbol-input"
                value={symbolInput}
                onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
                  setSymbolInput(event.target.value.toUpperCase())
                }
                placeholder="例如 AAPL"
                className="tnum uppercase"
                aria-describedby="symbol-input-hint"
              />
              <p
                id="symbol-input-hint"
                className="text-xs text-muted-foreground"
              >
                {parsed?.symbolFromFile
                  ? `CSV 已包含 symbol 列，将使用文件中的 ${parsed.symbolFromFile}`
                  : 'CSV 不含 symbol 列时使用该代码；若 CSV 含 symbol 列则以文件为准'}
              </p>
            </div>

            {formError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>无法导入</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {importError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>导入失败</AlertTitle>
                <AlertDescription>{importError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                onClick={handleImport}
                disabled={importPrices.isPending || isReadingFile}
              >
                {importPrices.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {importPrices.isPending ? '导入中…' : '导入'}
              </Button>
            </div>

            {lastImport ? (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-status-gain">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  上次导入：
                  <span className="tnum font-medium">{lastImport.symbol}</span>
                  ，新增{' '}
                  <span className="tnum font-medium">{lastImport.inserted}</span>{' '}
                  条，累计{' '}
                  <span className="tnum font-medium">{lastImport.total}</span> 条
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex h-full flex-col gap-3 rounded-md border border-border bg-muted/40 p-4">
            <div className="space-y-1">
              <h3 className="text-sm font-medium">示例 CSV 格式</h3>
              <p className="text-xs text-muted-foreground">
                第一行为表头，日期使用 YYYY-MM-DD 格式；可附加 symbol 列指定标的。
              </p>
            </div>
            <pre className="tnum overflow-x-auto rounded-sm border border-border bg-card p-3 text-xs leading-relaxed text-foreground">
              {SAMPLE_CSV_PREVIEW}
            </pre>
            <div className="mt-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadTemplate}
              >
                <Download className="h-4 w-4" />
                下载示例模板
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
};

export default CsvUploadCard;
