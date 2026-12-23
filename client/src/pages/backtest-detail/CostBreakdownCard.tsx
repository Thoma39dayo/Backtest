import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@client/src/components/ui/table';
import { fmtMoney, fmtPct, fmtSignedPct } from '@client/src/lib/format';
import type {
  BacktestRunDetail,
  EngineCostAssumptions,
} from '@shared/api.interface';
import { fmtSignedMoney, pnlToneClass } from './trade-format';

interface CostBreakdownCardProps {
  detail: BacktestRunDetail;
}

interface CostTile {
  label: string;
  value: string;
  toneClassName: string;
}

interface CostRow {
  label: string;
  amount: number;
  emphasis: boolean;
}

interface CostAssumptionTile {
  label: string;
  value: string;
}

const CostBreakdownCard = ({ detail }: CostBreakdownCardProps) => {
  const assumptions: EngineCostAssumptions | null = detail.costAssumptions;

  const tiles: CostTile[] = [
    {
      label: '毛利润',
      value: fmtSignedMoney(detail.grossProfit),
      toneClassName: pnlToneClass(detail.grossProfit),
    },
    {
      label: '净利润',
      value: fmtSignedMoney(detail.netProfit),
      toneClassName: `font-semibold ${pnlToneClass(detail.netProfit)}`,
    },
    {
      label: '毛收益%',
      value: fmtSignedPct(detail.grossReturnPct),
      toneClassName: pnlToneClass(detail.grossReturnPct),
    },
    {
      label: '净收益%',
      value: fmtSignedPct(detail.netReturnPct),
      toneClassName: `font-semibold ${pnlToneClass(detail.netReturnPct)}`,
    },
  ];

  const rows: CostRow[] = [
    {
      label: '佣金',
      amount: detail.totalCommission,
      emphasis: false,
    },
    {
      label: '滑点',
      amount: detail.totalSlippage,
      emphasis: false,
    },
    {
      label: '借券成本',
      amount: detail.totalBorrowCost,
      emphasis: false,
    },
    {
      label: '总成本',
      amount: detail.totalCosts,
      emphasis: true,
    },
  ];

  const assumptionTiles: CostAssumptionTile[] = assumptions
    ? [
        {
          label: '每笔佣金',
          value: fmtMoney(assumptions.commissionPerOrder),
        },
        {
          label: '佣金比例',
          value: fmtPct(assumptions.commissionPct),
        },
        {
          label: '滑点（%/次）',
          value: fmtPct(assumptions.slippagePct),
        },
        {
          label: '买卖价差',
          value: fmtPct(assumptions.spreadPct),
        },
        {
          label: '借券年化',
          value: fmtPct(assumptions.borrowRateAnnualPct),
        },
        {
          label: '无风险利率',
          value: fmtPct(assumptions.riskFreeRatePct),
        },
      ]
    : [];

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="font-display text-lg">成本对比</CardTitle>
        <p className="text-sm text-muted-foreground">
          毛收益扣除佣金、滑点与借券成本后得到净收益
        </p>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        <div
          data-ai-section-type="card-stat"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {tiles.map((tile: CostTile) => (
            <div
              key={tile.label}
              className="rounded-md border border-border bg-background px-3 py-2.5"
            >
              <p className="text-xs text-muted-foreground">{tile.label}</p>
              <p
                className={`tnum mt-1 text-base font-medium ${tile.toneClassName}`}
              >
                {tile.value}
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-md border border-border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs text-muted-foreground">
                  成本项
                </TableHead>
                <TableHead className="text-right text-xs text-muted-foreground">
                  金额
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row: CostRow) => (
                <TableRow key={row.label}>
                  <TableCell
                    className={
                      row.emphasis
                        ? 'font-medium text-foreground'
                        : 'text-muted-foreground'
                    }
                  >
                    {row.label}
                  </TableCell>
                  <TableCell
                    className={`tnum text-right ${row.emphasis ? 'font-medium text-foreground' : 'text-foreground'}`}
                  >
                    {fmtMoney(row.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div>
          <h3 className="text-sm font-medium">成本假设</h3>
          {assumptions ? (
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {assumptionTiles.map((tile: CostAssumptionTile) => (
                <div
                  key={tile.label}
                  className="rounded-md border border-border bg-background px-3 py-2.5"
                >
                  <p className="text-xs text-muted-foreground">{tile.label}</p>
                  <p className="tnum mt-1 text-sm font-medium">{tile.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              该记录为 V1.0 历史结果，未保存成本假设参数
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default CostBreakdownCard;
