import { SYNTHETIC_LABEL, SYNTHETIC_SYMBOLS } from '@shared/api.interface';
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
import { fmtMoney, fmtPct, fmtSignedPct } from '@client/src/lib/format';
import { cn } from '@client/src/lib/utils';
import type {
  RegressionResultItem,
  RegressionRunDetail,
  RegressionSummary,
} from '@shared/api.interface';
import {
  fmtDateTime,
  formatMetricValue,
  formatRMultiple,
  getRegressionStatusMeta,
  getSampleLabel,
  getWindowModeLabel,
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
  const forward = detail.windowMode === 'walk_forward';
  const selected = useMemo(
    () => forward ? results.filter(item => item.sample === 'out_of_sample') : results,
    [results, forward],
  );
  const metrics: RegressionMetrics = useMemo(() => computeRegressionMetrics(selected), [selected]);
  const statusMeta: RegressionStatusMeta = getRegressionStatusMeta(
    detail.status,
  );

  if (detail.status !== 'completed' || !selected.length) {
    return (
      <Alert variant={detail.status === 'failed' ? 'destructive' : 'default'}>
        <AlertCircle />
        <AlertDescription>
          {detail.strategyName} · {detail.symbol} · {statusMeta.label} · {detail.errorMessage || '暂无可用的汇总结果'}
        </AlertDescription>
      </Alert>
    );
  }
  const legacy = /^(1|2\.0)(\.|$)/.test(detail.engineVersion);
  const summary: RegressionSummary | null = legacy ? null : detail.summary;
  const windowCount: number = summary ? summary.windowCount : metrics.windowCount;
  const avgWindowReturnPct: number = summary
    ? summary.avgWindowReturnPct
    : metrics.avgReturnPct;
  const medianWindowReturnPct: number = summary
    ? summary.medianWindowReturnPct
    : metrics.medianReturnPct;
  const compoundedReturnPct = summary?.compoundedReturnPct ?? null;
  const positiveWindowPct: number = summary
    ? summary.positiveWindowRate
    : metrics.positiveRatioPct;
  const avgSharpeText: string = summary
    ? formatMetricValue(summary.avgWindowSharpeRatio)
    : formatMetricValue(metrics.avgSharpe);
  const avgReturnClassName: string =
    avgWindowReturnPct >= 0 ? 'text-status-gain' : 'text-status-loss';
  const compoundedClassName: string =
    compoundedReturnPct === null ? 'text-muted-foreground' : compoundedReturnPct >= 0 ? 'text-status-gain' : 'text-status-loss';
  const inSampleAvgReturnPct: number | null =
    summary?.inSampleAvgReturnPct ?? null;
  const outOfSampleAvgReturnPct: number | null =
    summary?.outOfSampleAvgReturnPct ?? null;
  const showSampleTiles: boolean =
    inSampleAvgReturnPct !== null || outOfSampleAvgReturnPct !== null;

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
              <span>{getWindowModeLabel(detail.windowMode)}</span>
              <span>{detail.resultCount} 个窗口</span>
              <span>引擎 v{detail.engineVersion}</span>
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

        {SYNTHETIC_SYMBOLS.includes(detail.symbol) ? (
          <Alert variant="warning" className="mt-4">
            <AlertCircle />
            <AlertDescription>{SYNTHETIC_LABEL} · 合成行情，仅供功能测试。</AlertDescription>
          </Alert>
        ) : null}
        {detail.errorMessage ? (
          <Alert variant="destructive" className="mt-4">
            <AlertCircle />
            <AlertDescription>{detail.errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div
          className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
          data-ai-section-type="card-stat"
        >
          <MetricTile label={forward ? '样本外窗口数' : '窗口数'} value={String(windowCount)} />
          <MetricTile
            label="算术平均窗口收益"
            value={fmtSignedPct(avgWindowReturnPct)}
            valueClassName={avgReturnClassName}
          />
          <MetricTile
            label="中位数窗口收益"
            value={fmtSignedPct(medianWindowReturnPct)}
            valueClassName={
              medianWindowReturnPct >= 0 ? 'text-status-gain' : 'text-status-loss'
            }
          />
          <MetricTile
            label={forward ? '样本外复利收益' : '窗口复利收益'}
            value={compoundedReturnPct === null ? 'N/A' : fmtSignedPct(compoundedReturnPct)}
            valueClassName={compoundedClassName}
          />
          <MetricTile
            label="正收益窗口占比"
            value={fmtPct(positiveWindowPct, 1)}
          />
          <MetricTile label="平均夏普比率" value={avgSharpeText} />
          <MetricTile
            label="平均最大回撤"
            value={fmtPct(metrics.avgMaxDrawdownPct)}
          />
          <MetricTile
            label="最大单窗口回撤"
            value={fmtPct(metrics.maxSingleDrawdownPct)}
          />
          {showSampleTiles ? (
            <MetricTile
              label="样本内平均收益"
              value={
                inSampleAvgReturnPct !== null
                  ? fmtSignedPct(inSampleAvgReturnPct)
                  : '—'
              }
              valueClassName={
                inSampleAvgReturnPct !== null && inSampleAvgReturnPct < 0
                  ? 'text-status-loss'
                  : 'text-status-gain'
              }
            />
          ) : null}
          {showSampleTiles ? (
            <MetricTile
              label="样本外平均收益"
              value={
                outOfSampleAvgReturnPct !== null
                  ? fmtSignedPct(outOfSampleAvgReturnPct)
                  : '—'
              }
              valueClassName={
                outOfSampleAvgReturnPct !== null && outOfSampleAvgReturnPct < 0
                  ? 'text-status-loss'
                  : 'text-status-gain'
              }
            />
          ) : null}
        </div>

        {legacy ? (
          <Alert variant="warning" className="mt-4">
            <AlertCircle />
            <AlertDescription>
              历史记录仅按已保存的窗口重新汇总，前进分析仅统计样本外窗口。请重新运行以获取新版复利指标。
            </AlertDescription>
          </Alert>
        ) : summary?.note ? (
          <p className="mt-3 text-xs text-muted-foreground">{summary.note}</p>
        ) : null}
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold">
            {forward ? '样本外窗口收益率对比' : '各窗口收益率对比'}
          </h3>
          <span className="text-xs text-muted-foreground">单位：%</span>
        </div>
        {results.length > 0 ? (
          <div className="mt-3">
            <RegressionCompareChart results={selected} />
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
                  <TableHead>样本</TableHead>
                  <TableHead className="text-right">区间收益率</TableHead>
                  <TableHead className="text-right">胜率</TableHead>
                  <TableHead className="text-right">夏普比率</TableHead>
                  <TableHead className="text-right">盈亏比</TableHead>
                  <TableHead className="text-right">平均R</TableHead>
                  <TableHead className="text-right">最大回撤</TableHead>
                  <TableHead className="text-right">交易次数</TableHead>
                  <TableHead className="text-right">交易成本</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((item: RegressionResultItem) => {
                  const gain: boolean = item.totalReturnPct >= 0;
                  const outOfSample: boolean = item.sample === 'out_of_sample';
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="tnum">
                        {item.windowStart} ~ {item.windowEnd}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-medium',
                            outOfSample
                              ? 'border-primary/30 bg-accent text-primary'
                              : 'border-border bg-muted text-muted-foreground',
                          )}
                        >
                          {getSampleLabel(item.sample)}
                        </span>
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
                        {formatMetricValue(item.sharpeRatio)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {formatMetricValue(item.profitFactor)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {formatRMultiple(item.avgRMultiple)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtPct(item.maxDrawdownPct)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {item.totalTrades}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtMoney(item.totalCosts)}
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
