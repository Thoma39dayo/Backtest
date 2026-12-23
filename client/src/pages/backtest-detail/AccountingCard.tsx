import { Badge } from '@client/src/components/ui/badge';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { fmtMoney } from '@client/src/lib/format';
import type { BacktestAccounting } from '@shared/api.interface';
import { fmtSignedMoney, pnlToneClass } from './trade-format';

interface AccountingCardProps {
  initialCapital: number;
  finalEquity: number;
  accounting: BacktestAccounting;
}

interface AccountingTile {
  label: string;
  value: string;
  toneClassName: string;
}

const AccountingCard = ({
  initialCapital,
  finalEquity,
  accounting,
}: AccountingCardProps) => {
  const tiles: AccountingTile[] = [
    {
      label: '初始资金',
      value: fmtMoney(initialCapital),
      toneClassName: 'text-foreground',
    },
    {
      label: '交易净盈亏合计',
      value: fmtSignedMoney(accounting.sumTradePnl),
      toneClassName: pnlToneClass(accounting.sumTradePnl),
    },
    {
      label: '最终权益',
      value: fmtMoney(finalEquity),
      toneClassName: 'text-foreground',
    },
    {
      label: '账务差额',
      value: fmtSignedMoney(accounting.difference),
      toneClassName: pnlToneClass(accounting.difference),
    },
  ];

  const resultClass: string = accounting.reconciled
    ? 'border-status-gain/40 bg-status-gain/10 text-status-gain'
    : 'border-status-loss/40 bg-status-loss/10 text-status-loss';

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="font-display text-lg">账务核对</CardTitle>
          <Badge variant="outline" className={`rounded-sm ${resultClass}`}>
            {accounting.reconciled ? '核对通过' : '核对不一致'}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          初始资金 + 交易净盈亏合计 = 最终权益，差额为 0 表示账务一致
        </p>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <div
          data-ai-section-type="card-stat"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {tiles.map((tile: AccountingTile) => (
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
      </CardContent>
    </Card>
  );
};

export default AccountingCard;
