import React from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';

import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Card } from '@client/src/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@client/src/components/ui/table';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import { ADJUSTMENT_METHOD_LABELS, SYNTHETIC_LABEL } from '@shared/api.interface';
import type { SymbolSummary } from '@shared/api.interface';
import { useSymbols } from './useData';

interface SymbolsCardProps {
  selectedSymbol: string | null;
  onSelectSymbol: (symbol: string) => void;
  onRequestDelete: (symbol: string) => void;
  onGoUpload: () => void;
  onGoDownload: () => void;
}

const SKELETON_ROWS: number[] = [0, 1, 2, 3, 4];

function fmtClose(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function adjustmentLabel(method: string): string {
  const label: string | undefined = ADJUSTMENT_METHOD_LABELS[method];
  return label ?? method;
}

const SymbolsTableSkeleton: React.FC = () => {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <div className="flex min-w-[640px] items-center gap-4 bg-muted/50 px-3 py-3">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="ml-auto h-3 w-14" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-12" />
      </div>
      {SKELETON_ROWS.map((row: number) => (
        <div
          key={row}
          className="flex min-w-[640px] items-center gap-4 border-t border-border px-3 py-3.5"
        >
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="ml-auto h-3.5 w-12" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 w-12" />
        </div>
      ))}
    </div>
  );
};

const SymbolsCard: React.FC<SymbolsCardProps> = ({
  selectedSymbol,
  onSelectSymbol,
  onRequestDelete,
  onGoUpload,
  onGoDownload,
}) => {
  const { data, isLoading, isError, error, refetch, isFetching } = useSymbols();
  const items: SymbolSummary[] = data?.items ?? [];

  return (
    <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">已导入标的</h2>
          <p className="text-sm text-muted-foreground">
            按标的汇总行情覆盖区间与最新收盘价
          </p>
        </div>
        {!isLoading && !isError ? (
          <span className="text-xs text-muted-foreground">
            共{' '}
            <span className="tnum font-medium text-foreground">
              {items.length}
            </span>{' '}
            个标的
          </span>
        ) : null}
      </div>

      <div className="mt-4">
        {isLoading ? <SymbolsTableSkeleton /> : null}

        {!isLoading && isError ? (
          <div className="flex flex-col items-start gap-3 rounded-md border border-destructive/40 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">行情列表加载失败</p>
                <p className="mt-0.5 text-muted-foreground">
                  {extractErrorMessage(error, '请稍后重试或检查网络连接')}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(): void => {
                void refetch();
              }}
              disabled={isFetching}
            >
              {isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              重试
            </Button>
          </div>
        ) : null}

        {!isLoading && !isError && items.length === 0 ? (
          <Empty className="border border-dashed border-border p-6 md:p-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Database />
              </EmptyMedia>
              <EmptyTitle>还没有行情数据</EmptyTitle>
              <EmptyDescription>
                下载历史行情或上传包含 OHLCV 的 CSV 文件，导入后即可在这里预览与管理。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onGoDownload}
                >
                  <Download className="h-4 w-4" />
                  去下载行情
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onGoUpload}
                >
                  <Upload className="h-4 w-4" />
                  去上传 CSV
                </Button>
              </div>
            </EmptyContent>
          </Empty>
        ) : null}

        {!isLoading && !isError && items.length > 0 ? (
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-xs text-muted-foreground">
                    标的
                  </TableHead>
                  <TableHead className="text-right text-xs text-muted-foreground">
                    K线数量
                  </TableHead>
                  <TableHead className="text-xs text-muted-foreground">
                    起始日期
                  </TableHead>
                  <TableHead className="text-xs text-muted-foreground">
                    结束日期
                  </TableHead>
                  <TableHead className="text-right text-xs text-muted-foreground">
                    最新收盘
                  </TableHead>
                  <TableHead className="text-right text-xs text-muted-foreground">
                    操作
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item: SymbolSummary) => {
                  const isSelected: boolean = selectedSymbol === item.symbol;
                  return (
                    <TableRow
                      key={item.symbol}
                      className={
                        isSelected ? 'bg-accent hover:bg-accent' : undefined
                      }
                    >
                      <TableCell
                        className={
                          isSelected
                            ? 'border-l-2 border-l-primary'
                            : 'border-l-2 border-l-transparent'
                        }
                      >
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tnum font-medium">
                              {item.symbol}
                            </span>
                            {item.isSynthetic ? (
                              <Badge
                                variant="outline"
                                className="border-warning/60 bg-warning/10 text-warning"
                              >
                                {SYNTHETIC_LABEL}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="tnum">{item.dataSource}</span>
                            <span aria-hidden="true">·</span>
                            <span>{adjustmentLabel(item.adjustmentMethod)}</span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {item.barCount.toLocaleString('en-US')}
                      </TableCell>
                      <TableCell className="tnum text-muted-foreground">
                        {fmtDate(item.startDate)}
                      </TableCell>
                      <TableCell className="tnum text-muted-foreground">
                        {fmtDate(item.endDate)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtClose(item.lastClose)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant={isSelected ? 'default' : 'outline'}
                            size="sm"
                            className="gap-1.5"
                            aria-pressed={isSelected}
                            aria-label={`预览 ${item.symbol} 的 K 线与数据完整性`}
                            onClick={(): void => onSelectSymbol(item.symbol)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {isSelected ? '已选中' : '预览'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={(): void => onRequestDelete(item.symbol)}
                            aria-label={`删除 ${item.symbol} 的行情数据`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            删除
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </div>
    </Card>
  );
};

export default SymbolsCard;
