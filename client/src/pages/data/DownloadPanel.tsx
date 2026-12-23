import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  AlertTriangle,
  CalendarIcon,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';

import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Calendar } from '@client/src/components/ui/calendar';
import { Card } from '@client/src/components/ui/card';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@client/src/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import { ADJUSTMENT_METHOD_LABELS } from '@shared/api.interface';
import type {
  BatchDownloadError,
  BatchDownloadRequest,
  BatchDownloadResponse,
  DownloadMarketDataRequest,
  DownloadMarketDataResponse,
  MarketDataProviderInfo,
  SymbolSearchItem,
  SymbolSummary,
} from '@shared/api.interface';
import {
  useBatchDownloadMutation,
  useDownloadMutation,
  useProvidersQuery,
  useSymbolSearchQuery,
  useSymbols,
} from './useData';

const SEARCH_DEBOUNCE_MS = 300;
const BATCH_DEFAULT_EXTRA: string[] = ['QQQ', 'SPY'];

function adjustmentLabel(method: string): string {
  const label: string | undefined = ADJUSTMENT_METHOD_LABELS[method];
  return label ?? method;
}

interface DateFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (next: string) => void;
}

const DateField: React.FC<DateFieldProps> = ({
  id,
  label,
  value,
  placeholder,
  onChange,
}) => {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-1.5">
        <Popover>
          <PopoverTrigger asChild>
            <Button
              id={id}
              type="button"
              variant="outline"
              className="w-full justify-start gap-2 font-normal"
            >
              <CalendarIcon className="h-4 w-4 text-muted-foreground" />
              <span className={value ? 'tnum' : 'text-muted-foreground'}>
                {value || placeholder}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={value ? dayjs(value).toDate() : undefined}
              defaultMonth={value ? dayjs(value).toDate() : undefined}
              onSelect={(date?: Date): void => {
                if (date) onChange(dayjs(date).format('YYYY-MM-DD'));
              }}
            />
          </PopoverContent>
        </Popover>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`清除${label}`}
            onClick={(): void => onChange('')}
          >
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
};

const DownloadPanel: React.FC = () => {
  const [symbolInput, setSymbolInput] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [showCandidates, setShowCandidates] = useState<boolean>(false);
  const [provider, setProvider] = useState<string>('auto');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [incremental, setIncremental] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [lastResult, setLastResult] =
    useState<DownloadMarketDataResponse | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<string[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchDownloadResponse | null>(
    null,
  );
  const batchInitializedRef = useRef<boolean>(false);

  const downloadMutation = useDownloadMutation();
  const batchMutation = useBatchDownloadMutation();
  const providersQuery = useProvidersQuery();
  const symbolsQuery = useSymbols();
  const searchQuery = useSymbolSearchQuery(searchKeyword);

  useEffect(() => {
    const timer: number = window.setTimeout(() => {
      setSearchKeyword(symbolInput.trim());
    }, SEARCH_DEBOUNCE_MS);
    return (): void => {
      window.clearTimeout(timer);
    };
  }, [symbolInput]);

  const candidates: SymbolSearchItem[] = searchQuery.data?.items ?? [];

  const selectableProviders: MarketDataProviderInfo[] = useMemo(
    () =>
      (providersQuery.data?.items ?? []).filter(
        (item: MarketDataProviderInfo): boolean => item.id !== 'auto',
      ),
    [providersQuery.data],
  );

  const defaultProvider: string = providersQuery.data?.defaultProvider ?? '';
  const defaultProviderInfo: MarketDataProviderInfo | undefined =
    selectableProviders.find(
      (item: MarketDataProviderInfo): boolean => item.id === defaultProvider,
    );
  const defaultProviderSuffix: string =
    defaultProviderInfo && !defaultProviderInfo.configured ? '，未配置' : '';
  const autoOptionLabel: string =
    defaultProvider.length > 0
      ? `自动选择（默认：${defaultProvider}${defaultProviderSuffix}）`
      : '自动选择（默认数据源）';

  const selectedProviderInfo: MarketDataProviderInfo | undefined =
    selectableProviders.find(
      (item: MarketDataProviderInfo): boolean => item.id === provider,
    );

  const batchCandidates: string[] = useMemo(() => {
    const ordered: string[] = [];
    const push = (value: string): void => {
      const normalized: string = value.trim().toUpperCase();
      if (normalized.length > 0 && !ordered.includes(normalized)) {
        ordered.push(normalized);
      }
    };
    (providersQuery.data?.universe ?? []).forEach((value: string): void =>
      push(value),
    );
    (providersQuery.data?.benchmarkSymbols ?? []).forEach(
      (value: string): void => push(value),
    );
    (symbolsQuery.data?.items ?? []).forEach((item: SymbolSummary): void =>
      push(item.symbol),
    );
    return ordered;
  }, [providersQuery.data, symbolsQuery.data]);

  useEffect(() => {
    if (batchInitializedRef.current) return;
    const data = providersQuery.data;
    if (!data) return;
    batchInitializedRef.current = true;
    const defaults: string[] = [];
    const push = (value: string): void => {
      const normalized: string = value.trim().toUpperCase();
      if (normalized.length > 0 && !defaults.includes(normalized)) {
        defaults.push(normalized);
      }
    };
    data.universe.forEach((value: string): void => push(value));
    BATCH_DEFAULT_EXTRA.forEach((value: string): void => push(value));
    setSelectedBatch(defaults);
  }, [providersQuery.data]);

  const buildDateError = (): string | null => {
    if (startDate.length > 0 && endDate.length > 0 && startDate > endDate) {
      return '开始日期不能晚于结束日期';
    }
    return null;
  };

  const handlePickCandidate = (symbol: string): void => {
    setSymbolInput(symbol);
    setSearchKeyword(symbol);
    setShowCandidates(false);
  };

  const handleDownload = (): void => {
    setFormError(null);
    setDownloadError(null);
    setLastResult(null);
    const symbol: string = symbolInput.trim().toUpperCase();
    if (symbol.length === 0) {
      setFormError('请输入或选择股票代码');
      return;
    }
    const dateError: string | null = buildDateError();
    if (dateError) {
      setFormError(dateError);
      return;
    }

    const payload: DownloadMarketDataRequest = { symbol, incremental };
    if (startDate) payload.startDate = startDate;
    if (endDate) payload.endDate = endDate;
    if (provider !== 'auto') payload.provider = provider;

    downloadMutation.mutate(payload, {
      onSuccess: (response: DownloadMarketDataResponse): void => {
        setLastResult(response);
        toast.success(
          `已更新 ${response.symbol}：新增 ${response.inserted} 条，更新 ${response.updated} 条`,
        );
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(
          error,
          '下载行情失败，请检查数据源配置或稍后重试',
        );
        logger.error('下载行情失败', error);
        setDownloadError(message);
        toast.error(message);
      },
    });
  };

  const toggleBatchSymbol = (symbol: string): void => {
    setSelectedBatch((prev: string[]) =>
      prev.includes(symbol)
        ? prev.filter((item: string): boolean => item !== symbol)
        : [...prev, symbol],
    );
  };

  const handleBatchDownload = (): void => {
    setBatchError(null);
    setBatchResult(null);
    if (selectedBatch.length === 0) {
      setBatchError('请至少选择一个标的');
      return;
    }
    const dateError: string | null = buildDateError();
    if (dateError) {
      setBatchError(dateError);
      return;
    }

    const payload: BatchDownloadRequest = {
      symbols: selectedBatch,
      incremental,
    };
    if (startDate) payload.startDate = startDate;
    if (endDate) payload.endDate = endDate;
    if (provider !== 'auto') payload.provider = provider;

    batchMutation.mutate(payload, {
      onSuccess: (response: BatchDownloadResponse): void => {
        setBatchResult(response);
        if (response.errors.length > 0) {
          toast.warning(
            `批量下载完成：成功 ${response.results.length} 个，失败 ${response.errors.length} 个`,
          );
        } else {
          toast.success(`批量下载完成：共 ${response.results.length} 个标的`);
        }
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(
          error,
          '批量下载失败，请检查数据源配置或稍后重试',
        );
        logger.error('批量下载行情失败', error);
        setBatchError(message);
        toast.error(message);
      },
    });
  };

  return (
    <section id="download-panel" className="scroll-mt-20">
      <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">下载行情</h2>
          <p className="text-sm text-muted-foreground">
            从数据源拉取历史日线行情，支持单标的增量更新与多标的批量下载
          </p>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-8">
          <div className="space-y-4">
            <h3 className="font-display text-lg font-semibold">单标的下载</h3>

            <div className="space-y-1.5">
              <Label htmlFor="download-symbol">股票代码</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="download-symbol"
                  value={symbolInput}
                  autoComplete="off"
                  placeholder="输入股票代码或名称，例如 AAPL"
                  className="pl-9"
                  onChange={(
                    event: React.ChangeEvent<HTMLInputElement>,
                  ): void => {
                    const next: string = event.target.value;
                    setSymbolInput(next);
                    setShowCandidates(next.trim().length > 0);
                  }}
                />
              </div>
              {showCandidates && searchKeyword.length > 0 ? (
                <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-background">
                  {searchQuery.isLoading ? (
                    <div className="space-y-2 p-3">
                      <Skeleton className="h-3.5 w-40" />
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3.5 w-36" />
                    </div>
                  ) : searchQuery.isError ? (
                    <p className="px-3 py-2 text-xs text-destructive">
                      {extractErrorMessage(
                        searchQuery.error,
                        '搜索标的失败，请稍后重试',
                      )}
                    </p>
                  ) : candidates.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted-foreground">
                      未找到匹配的标的，可直接填写代码后下载
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {candidates.map((item: SymbolSearchItem) => (
                        <li key={`${item.symbol}-${item.exchange}`}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="w-full justify-start gap-2 rounded-none px-3 py-2 font-normal"
                            onClick={(): void => handlePickCandidate(item.symbol)}
                          >
                            <span className="tnum font-medium">
                              {item.symbol}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {item.name}
                              {item.exchange ? ` · ${item.exchange}` : ''}
                            </span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="download-provider">数据源</Label>
              {providersQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : providersQuery.isError ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-destructive/40 px-3 py-2 text-xs text-destructive">
                  <span>
                    {extractErrorMessage(
                      providersQuery.error,
                      '数据源列表加载失败',
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={(): void => {
                      void providersQuery.refetch();
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    重试
                  </Button>
                </div>
              ) : (
                <Select
                  value={provider}
                  onValueChange={(value: string): void => setProvider(value)}
                >
                  <SelectTrigger id="download-provider" className="w-full">
                    <SelectValue placeholder="选择数据源" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">{autoOptionLabel}</SelectItem>
                    {selectableProviders.map(
                      (item: MarketDataProviderInfo) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.label}
                          {item.configured
                            ? ''
                            : ` · 未配置（需服务端环境变量 ${item.envVar}）`}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              )}
              {selectedProviderInfo?.note ? (
                <p className="text-xs text-muted-foreground">
                  {selectedProviderInfo.note}
                </p>
              ) : null}
            </div>

            {selectedProviderInfo && !selectedProviderInfo.configured ? (
              <Alert variant="warning" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>数据源未配置</AlertTitle>
                <AlertDescription>
                  {selectedProviderInfo.label} 尚未配置，下载将会失败；请在服务端配置环境变量{' '}
                  <span className="tnum">{selectedProviderInfo.envVar}</span>{' '}
                  后重试。
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <DateField
                id="download-start-date"
                label="开始日期"
                value={startDate}
                placeholder="默认 2018-01-01"
                onChange={setStartDate}
              />
              <DateField
                id="download-end-date"
                label="结束日期"
                value={endDate}
                placeholder="默认至今"
                onChange={setEndDate}
              />
            </div>

            <div className="flex items-start gap-2">
              <Checkbox
                id="download-incremental"
                checked={incremental}
                onCheckedChange={(
                  checked: boolean | 'indeterminate',
                ): void => setIncremental(checked === true)}
              />
              <div className="space-y-0.5">
                <Label htmlFor="download-incremental">增量更新</Label>
                <p className="text-xs text-muted-foreground">
                  只补齐尚未入库的交易日，保留已有行情数据
                </p>
              </div>
            </div>

            {formError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>无法下载</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {downloadError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>下载失败</AlertTitle>
                <AlertDescription>{downloadError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={handleDownload}
                disabled={downloadMutation.isPending}
              >
                {downloadMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {downloadMutation.isPending ? '下载中…' : '下载 / 更新行情'}
              </Button>
            </div>

            {lastResult ? (
              <div className="space-y-3 rounded-md border border-border bg-background p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 text-status-gain" />
                    <span className="tnum">{lastResult.symbol}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    数据源{' '}
                    <span className="tnum text-foreground">
                      {lastResult.provider}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    复权方式{' '}
                    <span className="text-foreground">
                      {adjustmentLabel(lastResult.adjustmentMethod)}
                    </span>
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">新增条数</dt>
                    <dd className="tnum font-medium">
                      {lastResult.inserted.toLocaleString('en-US')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">更新条数</dt>
                    <dd className="tnum font-medium">
                      {lastResult.updated.toLocaleString('en-US')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">累计条数</dt>
                    <dd className="tnum font-medium">
                      {lastResult.total.toLocaleString('en-US')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">数据区间</dt>
                    <dd className="tnum font-medium">
                      {fmtDate(lastResult.firstDate)} ~{' '}
                      {fmtDate(lastResult.lastDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">无效行</dt>
                    <dd
                      className={
                        lastResult.invalidRows > 0
                          ? 'tnum font-medium text-status-loss'
                          : 'tnum font-medium'
                      }
                    >
                      {lastResult.invalidRows}
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-muted-foreground">校验和</dt>
                    <dd className="tnum break-all font-medium">
                      {lastResult.checksum}
                    </dd>
                  </div>
                </dl>
                {lastResult.warnings.length > 0 ? (
                  <Alert variant="warning" className="rounded-md">
                    <AlertTriangle />
                    <AlertTitle>下载提示</AlertTitle>
                    <AlertDescription>
                      <ul className="list-disc space-y-0.5 pl-4">
                        {lastResult.warnings.map(
                          (warning: string, index: number) => (
                            <li key={`${index}-${warning}`}>{warning}</li>
                          ),
                        )}
                      </ul>
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-4 lg:border-l lg:border-border lg:pl-8">
            <div className="space-y-0.5">
              <h3 className="font-display text-lg font-semibold">批量下载</h3>
              <p className="text-sm text-muted-foreground">
                一次下载多个标的，使用上方选择的数据源、日期区间与增量设置
              </p>
            </div>

            {providersQuery.isLoading ? (
              <div className="space-y-2 rounded-md border border-border p-3">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3.5 w-48" />
                <Skeleton className="h-3.5 w-40" />
              </div>
            ) : batchCandidates.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
                暂无可选标的，请先确认数据源配置或导入本地标的
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    已选{' '}
                    <span className="tnum font-medium text-foreground">
                      {selectedBatch.length}
                    </span>{' '}
                    / {batchCandidates.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={(): void => setSelectedBatch([...batchCandidates])}
                    >
                      全选
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={(): void => setSelectedBatch([])}
                    >
                      清空
                    </Button>
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-background p-3">
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {batchCandidates.map((symbol: string) => (
                      <label
                        key={symbol}
                        htmlFor={`batch-symbol-${symbol}`}
                        className="flex cursor-pointer items-center gap-1.5 text-sm"
                      >
                        <Checkbox
                          id={`batch-symbol-${symbol}`}
                          checked={selectedBatch.includes(symbol)}
                          aria-label={`选择 ${symbol}`}
                          onCheckedChange={(): void =>
                            toggleBatchSymbol(symbol)
                          }
                        />
                        <span className="tnum">{symbol}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {batchError ? (
              <Alert variant="destructive" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>批量下载失败</AlertTitle>
                <AlertDescription>{batchError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={handleBatchDownload}
                disabled={batchMutation.isPending}
              >
                {batchMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {batchMutation.isPending
                  ? '批量下载中…'
                  : '批量下载选中标的'}
              </Button>
            </div>

            {batchResult ? (
              <div className="space-y-3">
                {batchResult.results.length > 0 ? (
                  <div className="rounded-md border border-border bg-background">
                    <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-xs text-muted-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-status-gain" />
                      成功{' '}
                      <span className="tnum font-medium text-foreground">
                        {batchResult.results.length}
                      </span>{' '}
                      个标的
                    </div>
                    <ul className="divide-y divide-border">
                      {batchResult.results.map(
                        (item: DownloadMarketDataResponse) => (
                          <li
                            key={item.symbol}
                            className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs"
                          >
                            <span className="tnum w-16 font-medium">
                              {item.symbol}
                            </span>
                            <span className="tnum">
                              新增 {item.inserted} · 更新 {item.updated} · 共{' '}
                              {item.total} 条
                            </span>
                            <span className="tnum text-muted-foreground">
                              {fmtDate(item.firstDate)} ~{' '}
                              {fmtDate(item.lastDate)}
                            </span>
                            {item.invalidRows > 0 ? (
                              <span className="tnum text-status-loss">
                                无效行 {item.invalidRows}
                              </span>
                            ) : null}
                            {item.warnings.length > 0 ? (
                              <span
                                className="text-warning"
                                title={item.warnings.join('；')}
                              >
                                提示 {item.warnings.length} 条
                              </span>
                            ) : null}
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}

                {batchResult.errors.length > 0 ? (
                  <Alert variant="destructive" className="rounded-md">
                    <AlertTriangle />
                    <AlertTitle>
                      失败 {batchResult.errors.length} 个标的
                    </AlertTitle>
                    <AlertDescription>
                      <ul className="list-disc space-y-0.5 pl-4">
                        {batchResult.errors.map((item: BatchDownloadError) => (
                          <li key={item.symbol}>
                            <span className="tnum font-medium">
                              {item.symbol}
                            </span>
                            ：{item.message}
                          </li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </Card>
    </section>
  );
};

export default DownloadPanel;
