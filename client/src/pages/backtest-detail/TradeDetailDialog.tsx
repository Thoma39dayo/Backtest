import { Badge } from '@client/src/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { fmtDate, fmtNumber, fmtSignedPct } from '@client/src/lib/format';
import type { BacktestTrade } from '@shared/api.interface';
import {
  directionBadgeClass,
  directionLabel,
  exitReasonLabel,
  fmtRMultiple,
  fmtSignedMoney,
  pnlToneClass,
  rStampClass,
} from './trade-format';

interface TradeDetailDialogProps {
  trade: BacktestTrade | null;
  onClose: () => void;
}

interface TradeDetailRow {
  label: string;
  value: string;
  toneClassName: string;
}

const TradeDetailDialog = ({ trade, onClose }: TradeDetailDialogProps) => {
  const rows: TradeDetailRow[] = trade
    ? [
        {
          label: '方向',
          value: directionLabel(trade.direction),
          toneClassName:
            trade.direction === 'LONG'
              ? 'text-status-gain'
              : 'text-status-loss',
        },
        {
          label: '入场日期',
          value: fmtDate(trade.entryDate),
          toneClassName: 'text-foreground',
        },
        {
          label: '入场价',
          value: `$${fmtNumber(trade.entryPrice)}`,
          toneClassName: 'text-foreground',
        },
        {
          label: '出场日期',
          value: fmtDate(trade.exitDate),
          toneClassName: 'text-foreground',
        },
        {
          label: '出场价',
          value: `$${fmtNumber(trade.exitPrice)}`,
          toneClassName: 'text-foreground',
        },
        {
          label: '数量',
          value: fmtNumber(trade.quantity),
          toneClassName: 'text-foreground',
        },
        {
          label: '盈亏',
          value: fmtSignedMoney(trade.pnl),
          toneClassName: pnlToneClass(trade.pnl),
        },
        {
          label: '收益率',
          value: fmtSignedPct(trade.returnPct),
          toneClassName: pnlToneClass(trade.returnPct),
        },
        {
          label: '出场原因',
          value: exitReasonLabel(trade.exitReason),
          toneClassName: 'text-foreground',
        },
      ]
    : [];

  return (
    <Dialog
      open={trade !== null}
      onOpenChange={(open: boolean): void => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="rounded-lg border-border bg-card sm:max-w-md">
        {trade ? (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="font-display text-lg">
                  交易详情
                </DialogTitle>
                <Badge
                  variant="outline"
                  className={`rounded-sm ${directionBadgeClass(trade.direction)}`}
                >
                  {directionLabel(trade.direction)}
                </Badge>
              </div>
              <DialogDescription>
                <span className="tnum">{fmtDate(trade.entryDate)}</span> 入场 ·{' '}
                <span className="tnum">{fmtDate(trade.exitDate)}</span> 出场
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {rows.map((row: TradeDetailRow) => (
                <div key={row.label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    {row.label}
                  </dt>
                  <dd
                    className={`tnum mt-0.5 text-sm font-medium ${row.toneClassName}`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">R 倍数</dt>
                <dd className="mt-1">
                  <span className={rStampClass(trade)}>
                    {fmtRMultiple(trade.rMultiple)}
                  </span>
                </dd>
              </div>
            </dl>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

export default TradeDetailDialog;
