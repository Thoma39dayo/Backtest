import type { BacktestRunDetail } from '@shared/api.interface';
import {
  fmtMoney,
  fmtNumber,
  fmtPct,
  fmtSignedPct,
} from '@client/src/lib/format';
import { pnlToneClass } from './trade-format';

interface MetricsGridProps {
  detail: BacktestRunDetail;
}

interface MetricItem {
  label: string;
  value: string;
  toneClassName: string;
}

const MetricsGrid = ({ detail }: MetricsGridProps) => {
  const items: MetricItem[] = [
    {
      label: '总收益率',
      value: fmtSignedPct(detail.totalReturnPct),
      toneClassName: `font-semibold ${pnlToneClass(detail.totalReturnPct)}`,
    },
    {
      label: '最终权益',
      value: fmtMoney(detail.finalEquity),
      toneClassName: 'text-foreground',
    },
    {
      label: '初始资金',
      value: fmtMoney(detail.initialCapital),
      toneClassName: 'text-muted-foreground',
    },
    {
      label: '胜率',
      value: fmtPct(detail.winRate),
      toneClassName: 'text-foreground',
    },
    {
      label: '盈亏比',
      value: fmtNumber(detail.profitFactor),
      toneClassName: 'text-foreground',
    },
    {
      label: '夏普比率',
      value: fmtNumber(detail.sharpeRatio),
      toneClassName: 'text-foreground',
    },
    {
      label: '最大回撤',
      value: fmtPct(detail.maxDrawdownPct),
      toneClassName: 'text-foreground',
    },
    {
      label: '交易次数',
      value: String(detail.totalTrades),
      toneClassName: 'text-foreground',
    },
    {
      label: '平均盈利',
      value: fmtSignedPct(detail.avgWinPct),
      toneClassName: pnlToneClass(detail.avgWinPct),
    },
    {
      label: '平均亏损',
      value: fmtPct(detail.avgLossPct),
      toneClassName: pnlToneClass(detail.avgLossPct),
    },
  ];

  return (
    <section
      data-ai-section-type="card-stat"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
    >
      {items.map((item: MetricItem) => (
        <div
          key={item.label}
          className="rounded-lg border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-accent/40"
        >
          <p className="text-xs text-muted-foreground">{item.label}</p>
          <p className={`tnum mt-1.5 text-base ${item.toneClassName}`}>
            {item.value}
          </p>
        </div>
      ))}
    </section>
  );
};

export default MetricsGrid;
