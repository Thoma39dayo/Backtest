import { useMemo } from 'react';
import { AlertCircle, ArrowUpRight, LineChart } from 'lucide-react';
import { Link } from 'react-router-dom';
import RegressionCompareChart from '@client/src/components/charts/RegressionCompareChart';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import {
  Empty,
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
import { fmtNumber, fmtPct, fmtSignedPct } from '@client/src/lib/format';
import { cn } from '@client/src/lib/utils';
import type {
  RegressionResultItem,
  RegressionRunDetail,
} from '@shared/api.interface';
import {
  fmtDateTime,
  getRegressionStatusMeta,
  type RegressionStatusMeta,
} from './regression-display';
import {
  computeRegressionMetrics,
  type RegressionMetrics,
} from './regression-metrics';

interface MetricTileProps {
  label: string;
  value: string;
  valueClassName?: string;
}

const MetricTile = ({ label, value, valueClassName }: MetricTileProps) => {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('tnum mt-1 text-lg font-medium', valueClassName)}>
        {value}
      </div>
    </div>
  );
};

interface RegressionDetailProps {
  detail: RegressionRunDetail;
}

const RegressionDetail = ({ detail }: RegressionDetailProps) => {
  const results: RegressionResultItem[] = detail.results;
  const metrics: RegressionMetrics = useMemo(
    () => computeRegressionMetrics(results),
    [results],
  );
  const statusMeta: RegressionStatusMeta = getRegressionStatusMeta(
    detail.status,
  );
  const returnClassName: string =
    metrics.avgReturnPct >= 0 ? 'text-status-gain' : 'text-status-loss';

  return (
    <section className="rise space-y-6">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">
              {detail.strategyName} · {detail.symbol}
            </h2>
            <p className="tnum mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>
                窗口 {detail.windowDays} 天 · 步长 {detail.stepDays} 天
              </span>
              <span>{detail.resultCount} 个窗口</span>
              <span>创建于 {fmtDateTime(detail.createdAt)}</span>
            </p>
          </div>
          <span
            className={cn(
              'inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium',
              statusMeta.className,
            )}
          >
            {statusMeta.label}
          </span>
        </div>

        {detail.errorMessage ? (
          <Alert variant="destructive" className="mt-4">
            <AlertCircle />
            <AlertDescription>{detail.errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div
          className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6"
          data-ai-section-type="card-stat"
        >
          <MetricTile
            label="窗口数"
            value={String(metrics.windowCount)}
          />
          <MetricTile
            label="平均收益率"
            value={fmtSignedPct(metrics.avgReturnPct)}
            valueClassName={returnClassName}
          />
          <MetricTile
            label="正收益窗口占比"
            value={fmtPct(metrics.positiveRatioPct, 1)}
          />
          <MetricTile
            label="平均夏普比率"
            value={fmtNumber(metrics.avgSharpe)}
          />
          <MetricTile
            label="平均最大回撤"
            value={fmtPct(metrics.avgMaxDrawdownPct)}
          />
          <MetricTile
            label="最大单窗口回撤"
            value={fmtPct(metrics.maxSingleDrawdownPct)}
          />
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold">
            各窗口收益率对比
          </h3>
          <span className="text-xs text-muted-foreground">单位：%</span>
        </div>
        {results.length > 0 ? (
          <div className="mt-3">
            <RegressionCompareChart results={results} />
          </div>
        ) : (
          <div className="mt-3 rounded-md border border-dashed border-border">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LineChart />
                </EmptyMedia>
                <EmptyTitle>没有窗口结果</EmptyTitle>
                <EmptyDescription>
                  这次回归没有生成可对比的窗口结果，调整窗口天数或步长后重新运行
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold">窗口结果明细</h3>
          <span className="tnum text-xs text-muted-foreground">
            共 {results.length} 个窗口
          </span>
        </div>
        {results.length > 0 ? (
          <div className="mt-3 overflow-hidden rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>窗口区间</TableHead>
                  <TableHead className="text-right">区间收益率</TableHead>
                  <TableHead className="text-right">胜率</TableHead>
                  <TableHead className="text-right">夏普比率</TableHead>
                  <TableHead className="text-right">最大回撤</TableHead>
                  <TableHead className="text-right">交易次数</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((item: RegressionResultItem) => {
                  const gain: boolean = item.totalReturnPct >= 0;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="tnum">
                        {item.windowStart} ~ {item.windowEnd}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'tnum text-right font-medium',
                          gain ? 'text-status-gain' : 'text-status-loss',
                        )}
                      >
                        {fmtSignedPct(item.totalReturnPct)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtPct(item.winRate, 1)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtNumber(item.sharpeRatio)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtPct(item.maxDrawdownPct)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {item.totalTrades}
                      </TableCell>
                      <TableCell className="text-right">
                        {item.backtestRunId ? (
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="text-primary"
                          >
                            <Link to={`/backtest/${item.backtestRunId}`}>
                              查看回测
                              <ArrowUpRight />
                            </Link>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default RegressionDetail;
