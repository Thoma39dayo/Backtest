import React, { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { AlertTriangle, Eye, RefreshCw } from 'lucide-react';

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
import type { StoredPriceBar } from '@shared/api.interface';
import { useCompletenessQuery, useStoredBarsQuery } from './useData';

interface CandlestickCardProps {
  symbol: string;
}

const MAX_BARS = 250;

interface CandleColors {
  gain: string;
  loss: string;
  border: string;
  axis: string;
}

interface VolumePoint {
  value: number;
  itemStyle: {
    color: string;
    opacity: number;
  };
}

function readCssColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value: string = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value.length > 0 ? value : fallback;
}

function readCandleColors(): CandleColors {
  return {
    gain: readCssColor('--status-gain', 'hsl(150 55% 38%)'),
    loss: readCssColor('--status-loss', 'hsl(2 70% 50%)'),
    border: readCssColor('--border', 'hsl(38 20% 84%)'),
    axis: readCssColor('--muted-foreground', 'hsl(30 8% 45%)'),
  };
}

function formatVolume(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

function adjustmentLabel(method: string): string {
  const label: string | undefined = ADJUSTMENT_METHOD_LABELS[method];
  return label ?? method;
}

const CandlestickCard: React.FC<CandlestickCardProps> = ({ symbol }) => {
  const barsQuery = useStoredBarsQuery(symbol);
  const completenessQuery = useCompletenessQuery(symbol);

  const allBars: StoredPriceBar[] | undefined = barsQuery.data?.items;
  const visibleBars: StoredPriceBar[] = useMemo(
    () => (allBars ?? []).slice(-MAX_BARS),
    [allBars],
  );
  const lastBar: StoredPriceBar | undefined =
    visibleBars[visibleBars.length - 1];

  const report = completenessQuery.data;
  const dataSource: string =
    report?.dataSource ?? lastBar?.dataSource ?? '—';
  const adjustmentMethod: string =
    report?.adjustmentMethod ?? lastBar?.adjustmentMethod ?? '';
  const isSynthetic: boolean = report?.isSynthetic === true;

  const option: EChartsOption | null = useMemo(() => {
    if (visibleBars.length === 0) return null;
    const colors: CandleColors = readCandleColors();
    const dates: string[] = visibleBars.map(
      (bar: StoredPriceBar): string => fmtDate(bar.tradeDate),
    );
    const ohlc: number[][] = visibleBars.map(
      (bar: StoredPriceBar): number[] => [
        bar.open,
        bar.close,
        bar.low,
        bar.high,
      ],
    );
    const volumes: VolumePoint[] = visibleBars.map(
      (bar: StoredPriceBar): VolumePoint => ({
        value: bar.volume,
        itemStyle: {
          color: bar.close >= bar.open ? colors.gain : colors.loss,
          opacity: 0.55,
        },
      }),
    );

    return {
      animation: false,
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      grid: [
        {
          left: '3%',
          right: '3%',
          top: '6%',
          height: '58%',
          containLabel: true,
        },
        {
          left: '3%',
          right: '3%',
          top: '70%',
          height: '18%',
          containLabel: true,
        },
      ],
      xAxis: [
        {
          type: 'category',
          gridIndex: 0,
          data: dates,
          boundaryGap: true,
          axisLine: { lineStyle: { color: colors.border } },
          axisTick: { show: false },
          axisLabel: { show: false },
          splitLine: { show: false },
        },
        {
          type: 'category',
          gridIndex: 1,
          data: dates,
          boundaryGap: true,
          axisLine: { lineStyle: { color: colors.border } },
          axisTick: { show: false },
          axisLabel: { color: colors.axis, fontSize: 11 },
        },
      ],
      yAxis: [
        {
          scale: true,
          gridIndex: 0,
          axisLabel: { color: colors.axis, fontSize: 11 },
          splitLine: {
            lineStyle: { color: colors.border, type: 'dashed' },
          },
        },
        {
          scale: true,
          gridIndex: 1,
          splitNumber: 2,
          axisLabel: {
            color: colors.axis,
            fontSize: 11,
            formatter: (value: number): string => formatVolume(value),
          },
          splitLine: { show: false },
        },
      ],
      dataZoom: [{ type: 'inside', xAxisIndex: [0, 1], start: 0, end: 100 }],
      series: [
        {
          name: 'K 线',
          type: 'candlestick',
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: ohlc,
          itemStyle: {
            color: colors.gain,
            color0: colors.loss,
            borderColor: colors.gain,
            borderColor0: colors.loss,
          },
        },
        {
          name: '成交量',
          type: 'bar',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: volumes,
          barWidth: '60%',
        },
      ],
    };
  }, [visibleBars]);

  return (
    <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold">
              <span className="tnum">{symbol}</span> 日 K 线
            </h2>
            {isSynthetic ? (
              <Badge
                variant="outline"
                className="border-warning/60 bg-warning/10 text-warning"
              >
                {SYNTHETIC_LABEL}
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            数据源 <span className="tnum">{dataSource}</span> · 复权方式{' '}
            {adjustmentLabel(adjustmentMethod)}
            {visibleBars.length > 0 ? (
              <>
                {' '}
                · 最近{' '}
                <span className="tnum">{visibleBars.length}</span> 个交易日
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="mt-4">
        {barsQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-[400px] w-full" />
            <div className="flex items-center gap-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ) : null}

        {!barsQuery.isLoading && barsQuery.isError ? (
          <div className="flex flex-col items-start gap-3 rounded-md border border-destructive/40 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">K 线数据加载失败</p>
                <p className="mt-0.5 text-muted-foreground">
                  {extractErrorMessage(
                    barsQuery.error,
                    '请稍后重试或检查网络连接',
                  )}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={barsQuery.isFetching}
              onClick={(): void => {
                void barsQuery.refetch();
              }}
            >
              {barsQuery.isFetching ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              重试
            </Button>
          </div>
        ) : null}

        {!barsQuery.isLoading &&
        !barsQuery.isError &&
        visibleBars.length === 0 ? (
          <Empty className="border border-dashed border-border p-6 md:p-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Eye />
              </EmptyMedia>
              <EmptyTitle>该标的还没有行情数据</EmptyTitle>
              <EmptyDescription>
                在下方下载或导入历史行情后，即可在这里查看日 K 线与成交量。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}

        {!barsQuery.isLoading && !barsQuery.isError && option ? (
          <ReactECharts
            option={option}
            theme="ud"
            notMerge
            className="h-[420px] w-full"
          />
        ) : null}
      </div>
    </Card>
  );
};

export default CandlestickCard;
