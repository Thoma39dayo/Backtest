import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@client/src/components/ui/table';
import {
  fmtMoney,
  fmtNumber,
  fmtPct,
  fmtSignedPct,
} from '@client/src/lib/format';
import { cn } from '@client/src/lib/utils';
import {
  SYNTHETIC_LABEL,
  type ComparisonRow,
  type MetricValue,
} from '@shared/api.interface';

const COLUMN_COUNT = 16;

function pnlToneClass(value: number): string {
  if (value > 0) return 'text-status-gain';
  if (value < 0) return 'text-status-loss';
  return 'text-foreground';
}

function formatMetric(value: MetricValue, digits = 2): string {
  if (value === null) return 'N/A';
  if (value === 'Infinity') return '∞';
  return Number.isFinite(value) ? value.toFixed(digits) : 'N/A';
}

interface ReturnCellProps {
  value: number | null;
}

const ReturnCell = ({ value }: ReturnCellProps) => {
  if (value === null) {
    return (
      <TableCell className="tnum text-right text-muted-foreground">N/A</TableCell>
    );
  }
  return (
    <TableCell
      className={cn(
        'tnum text-right font-medium',
        pnlToneClass(value),
      )}
    >
      {fmtSignedPct(value)}
    </TableCell>
  );
};

interface CompareTableProps {
  rows: ComparisonRow[];
}

const CompareTable = ({ rows }: CompareTableProps) => {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Symbol</TableHead>
            <TableHead>测试区间</TableHead>
            <TableHead className="text-right">策略收益%</TableHead>
            <TableHead className="text-right">买入持有%</TableHead>
            <TableHead className="text-right">SPY%</TableHead>
            <TableHead className="text-right">QQQ%</TableHead>
            <TableHead className="text-right">CAGR%</TableHead>
            <TableHead className="text-right">最大回撤%</TableHead>
            <TableHead className="text-right">夏普</TableHead>
            <TableHead className="text-right">盈亏比</TableHead>
            <TableHead className="text-right">胜率%</TableHead>
            <TableHead className="text-right">平均R</TableHead>
            <TableHead className="text-right">交易次数</TableHead>
            <TableHead className="text-right">交易成本</TableHead>
            <TableHead className="text-right">市场暴露</TableHead>
            <TableHead>数据源</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row: ComparisonRow) => {
            if (row.error) {
              return (
                <TableRow key={row.symbol}>
                  <TableCell className="tnum align-top font-medium">
                    {row.symbol}
                  </TableCell>
                  <TableCell
                    colSpan={COLUMN_COUNT - 1}
                    className="text-xs text-destructive"
                  >
                    {row.error}
                  </TableCell>
                </TableRow>
              );
            }
            return (
              <TableRow key={row.symbol}>
                <TableCell className="align-top">
                  <div className="flex flex-col gap-0.5">
                    {row.runId ? (
                      <Link
                        to={`/backtest/${row.runId}`}
                        className="tnum inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {row.symbol}
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    ) : (
                      <span className="tnum font-medium">{row.symbol}</span>
                    )}
                    {row.isSynthetic ? (
                      <span className="w-fit rounded-sm border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {SYNTHETIC_LABEL}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="tnum align-top text-xs">
                  {row.startDate} ~ {row.endDate}
                </TableCell>
                <ReturnCell value={row.strategyReturnPct} />
                <ReturnCell value={row.buyHoldReturnPct} />
                <ReturnCell value={row.spyReturnPct} />
                <ReturnCell value={row.qqqReturnPct} />
                <ReturnCell value={row.cagrPct} />
                <TableCell className="tnum text-right">
                  {fmtPct(row.maxDrawdownPct)}
                </TableCell>
                <TableCell className="tnum text-right">
                  {formatMetric(row.sharpeRatio)}
                </TableCell>
                <TableCell className="tnum text-right">
                  {formatMetric(row.profitFactor)}
                </TableCell>
                <TableCell className="tnum text-right">
                  {fmtPct(row.winRate, 1)}
                </TableCell>
                <TableCell className="tnum text-right">
                  {fmtNumber(row.avgRMultiple)}R
                </TableCell>
                <TableCell className="tnum text-right">
                  {row.totalTrades}
                </TableCell>
                <TableCell className="tnum text-right">
                  {fmtMoney(row.totalCosts)}
                </TableCell>
                <TableCell className="tnum text-right text-xs">
                  <div>敞口 {fmtPct(row.capitalExposurePct, 1)}</div>
                  <div className="text-muted-foreground">
                    在场 {fmtPct(row.timeInMarketPct, 1)}
                  </div>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {row.dataSource}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

export default CompareTable;
