import React from 'react';
import { AlertTriangle, Database, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Card } from '@client/src/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import { ADJUSTMENT_METHOD_LABELS, SYNTHETIC_LABEL } from '@shared/api.interface';
import { useCompletenessQuery } from './useData';

interface CompletenessCardProps {
  symbol: string;
}

interface StatItem {
  label: string;
  value: string;
  isAlert: boolean;
}

const MAX_VISIBLE_MISSING: number = 12;

function adjustmentLabel(method: string): string {
  const label: string | undefined = ADJUSTMENT_METHOD_LABELS[method];
  return label ?? method;
}

const CompletenessCard: React.FC<CompletenessCardProps> = ({ symbol }) => {
  const { data: report, isLoading, isError, error, refetch, isFetching } =
    useCompletenessQuery(symbol);

  const stats: StatItem[] = report
    ? [
        {
          label: '行情条数',
          value: report.rowCount.toLocaleString('en-US'),
          isAlert: false,
        },
        {
          label: '数据区间',
          value: `${fmtDate(report.firstDate)} ~ ${fmtDate(report.lastDate)}`,
          isAlert: false,
        },
        {
          label: '应有交易日',
          value: report.expectedTradingDays.toLocaleString('en-US'),
          isAlert: false,
        },
        {
          label: '缺失交易日',
          value: report.missingCount.toLocaleString('en-US'),
          isAlert: report.missingCount > 0,
        },
        {
          label: '异常 OHLC',
          value: report.invalidOhlc.toLocaleString('en-US'),
          isAlert: report.invalidOhlc > 0,
        },
        {
          label: '重复日期',
          value: report.duplicateDates.toLocaleString('en-US'),
          isAlert: report.duplicateDates > 0,
        },
      ]
    : [];

  const visibleMissing: string[] = report
    ? report.missingDates.slice(0, MAX_VISIBLE_MISSING)
    : [];
  const hiddenMissingCount: number = report
    ? Math.max(report.missingDates.length - visibleMissing.length, 0)
    : 0;

  return (
    <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold">数据完整性</h2>
            {report?.isSynthetic ? (
              <Badge
                variant="outline"
                className="border-warning/60 bg-warning/10 text-warning"
              >
                {SYNTHETIC_LABEL}
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            标的 <span className="tnum text-foreground">{symbol}</span>
            {report ? (
              <>
                {' '}
                · 数据源{' '}
                <span className="tnum text-foreground">
                  {report.dataSource}
                </span>{' '}
                · 复权方式{' '}
                <span className="text-foreground">
                  {adjustmentLabel(report.adjustmentMethod)}
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
            <Skeleton className="h-3 w-40" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <div className="flex flex-col items-start gap-3 rounded-md border border-destructive/40 bg-card p-4">
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">完整性检查失败</p>
                <p className="mt-0.5 text-muted-foreground">
                  {extractErrorMessage(error, '请稍后重试或检查网络连接')}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={(): void => {
                void refetch();
              }}
            >
              <RefreshCw className="h-4 w-4" />
              重试
            </Button>
          </div>
        ) : null}

        {!isLoading && !isError && report && report.rowCount === 0 ? (
          <Empty className="border border-dashed border-border p-4 md:p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Database />
              </EmptyMedia>
              <EmptyTitle>该标的暂无行情数据</EmptyTitle>
              <EmptyDescription>
                先下载或导入历史行情，再回来查看完整性报告。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}

        {!isLoading && !isError && report && report.rowCount > 0 ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3">
              {stats.map((item: StatItem) => (
                <div
                  key={item.label}
                  className="rounded-md border border-border bg-background p-3"
                >
                  <dt className="text-xs text-muted-foreground">
                    {item.label}
                  </dt>
                  <dd
                    className={
                      item.isAlert
                        ? 'tnum mt-1 text-sm font-medium text-status-loss'
                        : 'tnum mt-1 text-sm font-medium'
                    }
                  >
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>

            {report.missingDates.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  缺失交易日（显示前 {visibleMissing.length} 个）
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {visibleMissing.map((date: string) => (
                    <span
                      key={date}
                      className="tnum rounded-sm border border-border bg-muted/50 px-1.5 py-0.5 text-xs"
                    >
                      {fmtDate(date)}
                    </span>
                  ))}
                  {hiddenMissingCount > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      另有 {hiddenMissingCount} 个未列出
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {report.warnings.length > 0 ? (
              <Alert variant="warning" className="rounded-md">
                <AlertTriangle />
                <AlertTitle>完整性提示</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {report.warnings.map(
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
    </Card>
  );
};

export default CompletenessCard;
