import type {
  BacktestRunDetail,
  MetricValue,
  PerformanceMetrics,
} from '@shared/api.interface';
import {
  fmtMoney,
  fmtNumber,
  fmtPct,
  fmtSignedPct,
} from '@client/src/lib/format';
import { formatMetricValue } from '@client/src/pages/backtest/format';
import { fmtRMultiple, fmtSignedMoney, pnlToneClass } from './trade-format';

interface MetricsGridProps {
  detail: BacktestRunDetail;
}

interface MetricItem {
  label: string;
  value: string;
  toneClassName: string;
}

interface MetricGroup {
  key: string;
  title: string;
  description: string;
  items: MetricItem[];
}

const NOT_AVAILABLE: string = 'N/A';

const nullablePct = (value: number | null, signed = false): string => {
  if (value === null) return NOT_AVAILABLE;
  return signed ? fmtSignedPct(value) : fmtPct(value);
};

const nullableTone = (value: number | null): string =>
  value === null ? 'text-foreground' : pnlToneClass(value);

const MetricsGrid = ({ detail }: MetricsGridProps) => {
  const metrics: PerformanceMetrics | null = detail.metrics;

  const totalReturnPct: number = metrics
    ? metrics.totalReturnPct
    : detail.totalReturnPct;
  const winRate: number = metrics ? metrics.winRate : detail.winRate;
  const avgWinPct: number = metrics ? metrics.avgWinPct : detail.avgWinPct;
  const avgLossPct: number = metrics ? metrics.avgLossPct : detail.avgLossPct;
  const maxDrawdownPct: number = metrics
    ? metrics.maxDrawdownPct
    : detail.maxDrawdownPct;
  const totalTrades: number = metrics
    ? metrics.totalTrades
    : detail.totalTrades;
  const sharpeRatio: MetricValue = metrics
    ? metrics.sharpeRatio
    : detail.sharpeRatio;
  const profitFactor: MetricValue = metrics
    ? metrics.profitFactor
    : detail.profitFactor;
  const grossProfit: number = metrics ? metrics.grossProfit : detail.grossProfit;
  const netProfit: number = metrics ? metrics.netProfit : detail.netProfit;
  const totalCommission: number = metrics
    ? metrics.totalCommission
    : detail.totalCommission;
  const totalSlippage: number = metrics
    ? metrics.totalSlippage
    : detail.totalSlippage;
  const totalBorrowCost: number = metrics
    ? metrics.totalBorrowCost
    : detail.totalBorrowCost;
  const totalCosts: number = metrics ? metrics.totalCosts : detail.totalCosts;

  const returnItems: MetricItem[] = [
    {
      label: '总收益率',
      value: fmtSignedPct(totalReturnPct),
      toneClassName: `font-semibold ${pnlToneClass(totalReturnPct)}`,
    },
    {
      label: '年化收益 CAGR',
      value: metrics ? nullablePct(metrics.cagrPct, true) : NOT_AVAILABLE,
      toneClassName: metrics ? nullableTone(metrics.cagrPct) : 'text-foreground',
    },
    {
      label: '月均收益',
      value: metrics
        ? nullablePct(metrics.avgMonthlyReturnPct, true)
        : NOT_AVAILABLE,
      toneClassName: metrics
        ? nullableTone(metrics.avgMonthlyReturnPct)
        : 'text-foreground',
    },
    {
      label: '毛收益',
      value: metrics ? fmtSignedPct(metrics.grossReturnPct) : NOT_AVAILABLE,
      toneClassName: metrics
        ? pnlToneClass(metrics.grossReturnPct)
        : 'text-foreground',
    },
    {
      label: '净收益',
      value: metrics ? fmtSignedPct(metrics.netReturnPct) : NOT_AVAILABLE,
      toneClassName: metrics
        ? pnlToneClass(metrics.netReturnPct)
        : 'text-foreground',
    },
  ];

  const riskItems: MetricItem[] = [
    {
      label: '夏普比率',
      value: formatMetricValue(sharpeRatio),
      toneClassName: 'text-foreground',
    },
    {
      label: '索提诺比率',
      value: metrics ? formatMetricValue(metrics.sortinoRatio) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '卡玛比率',
      value: metrics ? formatMetricValue(metrics.calmarRatio) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '最大回撤',
      value: fmtPct(maxDrawdownPct),
      toneClassName: 'text-foreground',
    },
    {
      label: '最大回撤持续天数',
      value:
        metrics && metrics.maxDrawdownDurationDays !== null
          ? `${metrics.maxDrawdownDurationDays} 天`
          : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '年化波动率',
      value: metrics ? nullablePct(metrics.annualizedVolatilityPct) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '最大连续亏损次数',
      value: metrics ? String(metrics.maxConsecutiveLosses) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
  ];

  const tradeItems: MetricItem[] = [
    {
      label: '交易次数',
      value: String(totalTrades),
      toneClassName: 'text-foreground',
    },
    {
      label: '盈利笔数',
      value: metrics ? String(metrics.winningTrades) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '亏损笔数',
      value: metrics ? String(metrics.losingTrades) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '持平笔数',
      value: metrics ? String(metrics.breakEvenTrades) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '胜率',
      value: fmtPct(winRate),
      toneClassName: 'text-foreground',
    },
    {
      label: '平均盈利%',
      value: fmtSignedPct(avgWinPct),
      toneClassName: pnlToneClass(avgWinPct),
    },
    {
      label: '平均亏损%',
      value: fmtPct(avgLossPct),
      toneClassName: pnlToneClass(avgLossPct),
    },
    {
      label: '平均 R 倍数',
      value: metrics ? fmtRMultiple(metrics.avgRMultiple) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '单笔期望值',
      value: metrics
        ? fmtSignedMoney(metrics.expectedValuePerTrade)
        : NOT_AVAILABLE,
      toneClassName: metrics
        ? pnlToneClass(metrics.expectedValuePerTrade)
        : 'text-foreground',
    },
    {
      label: '期望 R',
      value: metrics ? fmtRMultiple(metrics.expectancyR) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '盈亏比',
      value: formatMetricValue(profitFactor),
      toneClassName: 'text-foreground',
    },
    {
      label: '平均持仓天数',
      value: metrics
        ? `${fmtNumber(metrics.avgHoldingPeriodDays, 1)} 天`
        : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '最大单笔盈利',
      value: metrics
        ? fmtSignedMoney(metrics.largestWinningTrade)
        : NOT_AVAILABLE,
      toneClassName: 'text-status-gain',
    },
    {
      label: '最大单笔亏损',
      value: metrics
        ? fmtSignedMoney(metrics.largestLosingTrade)
        : NOT_AVAILABLE,
      toneClassName: 'text-status-loss',
    },
    {
      label: '平均资金暴露',
      value: metrics ? fmtPct(metrics.capitalExposurePct) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
    {
      label: '在场时间比例',
      value: metrics ? fmtPct(metrics.timeInMarketPct) : NOT_AVAILABLE,
      toneClassName: 'text-foreground',
    },
  ];

  const costItems: MetricItem[] = [
    {
      label: '毛利润',
      value: fmtSignedMoney(grossProfit),
      toneClassName: pnlToneClass(grossProfit),
    },
    {
      label: '净利润',
      value: fmtSignedMoney(netProfit),
      toneClassName: `font-semibold ${pnlToneClass(netProfit)}`,
    },
    {
      label: '佣金',
      value: fmtMoney(totalCommission),
      toneClassName: 'text-foreground',
    },
    {
      label: '滑点',
      value: fmtMoney(totalSlippage),
      toneClassName: 'text-foreground',
    },
    {
      label: '借券成本',
      value: fmtMoney(totalBorrowCost),
      toneClassName: 'text-foreground',
    },
    {
      label: '总成本',
      value: fmtMoney(totalCosts),
      toneClassName: 'font-semibold text-foreground',
    },
  ];

  const groups: MetricGroup[] = [
    {
      key: 'return',
      title: '收益',
      description: '区间收益、年化表现与成本前后对比',
      items: returnItems,
    },
    {
      key: 'risk',
      title: '风险',
      description: '回撤、波动与风险调整后收益',
      items: riskItems,
    },
    {
      key: 'trade',
      title: '交易',
      description: '交易笔数、胜率与单笔期望',
      items: tradeItems,
    },
    {
      key: 'cost',
      title: '成本',
      description: '毛利润到净利润的成本拆解',
      items: costItems,
    },
  ];

  return (
    <section data-ai-section-type="card-stat" className="space-y-6">
      {groups.map((group: MetricGroup) => (
        <div key={group.key}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
            <h2 className="font-display text-lg font-semibold">{group.title}</h2>
            <span className="text-xs text-muted-foreground">
              {group.description}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {group.items.map((item: MetricItem) => (
              <div
                key={`${group.key}-${item.label}`}
                className="rounded-lg border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className={`tnum mt-1.5 text-base ${item.toneClassName}`}>
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      ))}
      {!metrics ? (
        <p className="text-xs text-muted-foreground">
          该记录为 V1.0 历史结果，仅保存基础绩效字段，扩展指标显示为 N/A
        </p>
      ) : null}
    </section>
  );
};

export default MetricsGrid;
