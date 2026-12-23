import { AlertCircle, Eye, LineChart, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
import { Button, buttonVariants } from '@client/src/components/ui/button';
import { Card } from '@client/src/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@client/src/components/ui/table';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate, fmtPct, fmtSignedPct } from '@client/src/lib/format';
import {
  EXECUTION_MODE_LABELS,
  type BacktestRunSummary,
} from '@shared/api.interface';
import { BacktestsTableSkeleton } from './BacktestSkeletons';
import {
  engineVersionBadgeClass,
  executionModeBadgeClass,
  executionModeShortLabel,
  formatMetricValue,
  pnlToneClass,
} from './format';
import { useBacktestsQuery } from './useBacktests';

interface BacktestListCardProps {
  onRequestDelete: (item: BacktestRunSummary) => void;
}

const BacktestListCard = ({ onRequestDelete }: BacktestListCardProps) => {
  const query = useBacktestsQuery();
  const items: BacktestRunSummary[] = query.data ?? [];

  const handleRetry = (): void => {
    void query.refetch();
  };

  const handleGoRun = (): void => {
    const section: HTMLElement | null =
      document.getElementById('run-backtest');
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">回测记录</h2>
          <p className="text-sm text-muted-foreground">
            按创建时间从新到旧列出每次回测的绩效概览
          </p>
        </div>
        {!query.isLoading && !query.error ? (
          <span className="text-xs text-muted-foreground">
            共{' '}
            <span className="tnum font-medium text-foreground">
              {items.length}
            </span>{' '}
            条记录
          </span>
        ) : null}
      </div>

      {query.isLoading ? <BacktestsTableSkeleton /> : null}

      {!query.isLoading && query.error ? (
        <Alert variant="destructive" className="mt-4">
          <AlertCircle />
          <AlertDescription>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {extractErrorMessage(query.error, '加载回测记录失败')}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRetry}
                disabled={query.isFetching}
              >
                <RefreshCw
                  className={
                    query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'
                  }
                />
                重试
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {!query.isLoading && !query.error && items.length === 0 ? (
        <Empty className="mt-4 border border-dashed border-border p-6 md:p-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LineChart />
            </EmptyMedia>
            <EmptyTitle>还没有回测记录</EmptyTitle>
            <EmptyDescription>
              在上方选择策略与标的运行一次回测，完成后可在这里查看绩效、权益曲线与交易明细
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleGoRun}
            >
              去运行回测
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

      {!query.isLoading && !query.error && items.length > 0 ? (
        <div className="mt-4 overflow-hidden rounded-md border border-border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs text-muted-foreground">
                  策略
                </TableHead>
                <TableHead className="text-xs text-muted-foreground">
                  标的
                </TableHead>
                <TableHead className="text-xs text-muted-foreground">
                  区间
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  总收益率
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  胜率
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  夏普比率
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  盈亏比
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  最大回撤
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  交易次数
                </TableHead>
                <TableHead className="text-xs text-muted-foreground">
                  创建时间
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  操作
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item: BacktestRunSummary) => (
                <TableRow key={item.id}>
                  <TableCell className="max-w-[16rem]">
                    <div className="truncate font-medium">
                      {item.strategyName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`tnum rounded-sm ${engineVersionBadgeClass(item.engineVersion)}`}
                        title={`引擎版本 v${item.engineVersion}`}
                      >
                        v{item.engineVersion}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`rounded-sm ${executionModeBadgeClass(item.executionMode)}`}
                        title={EXECUTION_MODE_LABELS[item.executionMode]}
                      >
                        {executionModeShortLabel(item.executionMode)}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className="tnum">{item.symbol}</TableCell>
                  <TableCell className="tnum text-muted-foreground">
                    {fmtDate(item.startDate)} ~ {fmtDate(item.endDate)}
                  </TableCell>
                  <TableCell
                    className={`tnum text-right font-medium ${pnlToneClass(item.totalReturnPct)}`}
                  >
                    {fmtSignedPct(item.totalReturnPct)}
                  </TableCell>
                  <TableCell className="tnum text-right">
                    {fmtPct(item.winRate)}
                  </TableCell>
                  <TableCell className="tnum text-right">
                    {formatMetricValue(item.sharpeRatio)}
                  </TableCell>
                  <TableCell className="tnum text-right">
                    {formatMetricValue(item.profitFactor)}
                  </TableCell>
                  <TableCell className="tnum text-right">
                    {fmtPct(item.maxDrawdownPct)}
                  </TableCell>
                  <TableCell className="tnum text-right">
                    {item.totalTrades}
                  </TableCell>
                  <TableCell className="tnum text-muted-foreground">
                    {fmtDate(item.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link
                        to={`/backtest/${item.id}`}
                        className={buttonVariants({
                          variant: 'outline',
                          size: 'sm',
                        })}
                        aria-label={`查看 ${item.strategyName} 在 ${item.symbol} 上的回测详情`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        查看
                      </Link>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={(): void => onRequestDelete(item)}
                        aria-label={`删除 ${item.strategyName} 在 ${item.symbol} 上的回测记录`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </Card>
  );
};

export default BacktestListCard;
