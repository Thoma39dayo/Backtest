import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';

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
import { fmtDate, fmtNumber, fmtSignedPct } from '@client/src/lib/format';
import type { BacktestTrade } from '@shared/api.interface';
import TradeDetailDialog from './TradeDetailDialog';
import {
  directionBadgeClass,
  directionLabel,
  exitReasonLabel,
  fmtRMultiple,
  fmtSignedMoney,
  pnlToneClass,
  rStampClass,
} from './trade-format';

interface TradesTableProps {
  trades: BacktestTrade[];
}

const TradesTable = ({ trades }: TradesTableProps) => {
  const [selectedTrade, setSelectedTrade] = useState<BacktestTrade | null>(
    null,
  );

  const handleOpenTrade = (trade: BacktestTrade): void => {
    setSelectedTrade(trade);
  };

  const handleCloseTrade = (): void => {
    setSelectedTrade(null);
  };

  return (
    <>
      <Card className="rounded-lg border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
          <div className="space-y-0.5">
            <h2 className="font-display text-lg font-semibold">交易明细</h2>
            <p className="text-sm text-muted-foreground">
              点击任意一行查看该笔交易的完整信息
            </p>
          </div>
          <span className="text-xs text-muted-foreground">
            共{' '}
            <span className="tnum font-medium text-foreground">
              {trades.length}
            </span>{' '}
            笔交易
          </span>
        </div>

        <div className="p-5 pt-0">
          {trades.length === 0 ? (
            <Empty className="border border-dashed border-border p-6 md:p-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Activity />
                </EmptyMedia>
                <EmptyTitle>该区间未触发交易信号</EmptyTitle>
                <EmptyDescription>
                  当前区间内策略没有产生任何入场信号，可调整策略参数或换一个时间区间重新运行回测
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Link
                  to="/backtest"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  返回回测列表
                </Link>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs text-muted-foreground">
                      方向
                    </TableHead>
                    <TableHead className="text-xs text-muted-foreground">
                      入场日期
                    </TableHead>
                    <TableHead className="text-xs text-muted-foreground">
                      出场日期
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      入场价
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      出场价
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      数量
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      盈亏
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      收益率
                    </TableHead>
                    <TableHead className="text-right text-xs text-muted-foreground">
                      R 倍数
                    </TableHead>
                    <TableHead className="text-xs text-muted-foreground">
                      出场原因
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trades.map((trade: BacktestTrade) => (
                    <TableRow
                      key={trade.id}
                      className="cursor-pointer hover:bg-muted/70"
                      title="点击查看交易详情"
                      onClick={(): void => handleOpenTrade(trade)}
                    >
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`rounded-sm ${directionBadgeClass(trade.direction)}`}
                        >
                          {directionLabel(trade.direction)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="tnum h-auto min-h-0 px-0 py-0 text-[13px] font-medium text-primary hover:text-primary/80"
                          aria-label={`查看交易详情：${directionLabel(trade.direction)}，${fmtDate(trade.entryDate)} 入场`}
                          onClick={(
                            event: MouseEvent<HTMLButtonElement>,
                          ): void => {
                            event.stopPropagation();
                            handleOpenTrade(trade);
                          }}
                        >
                          {fmtDate(trade.entryDate)}
                        </Button>
                      </TableCell>
                      <TableCell className="tnum text-muted-foreground">
                        {fmtDate(trade.exitDate)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtNumber(trade.entryPrice)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtNumber(trade.exitPrice)}
                      </TableCell>
                      <TableCell className="tnum text-right">
                        {fmtNumber(trade.quantity)}
                      </TableCell>
                      <TableCell
                        className={`tnum text-right font-medium ${pnlToneClass(trade.pnl)}`}
                      >
                        {fmtSignedMoney(trade.pnl)}
                      </TableCell>
                      <TableCell
                        className={`tnum text-right ${pnlToneClass(trade.returnPct)}`}
                      >
                        {fmtSignedPct(trade.returnPct)}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className={rStampClass(trade)}>
                          {fmtRMultiple(trade.rMultiple)}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {exitReasonLabel(trade.exitReason)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </Card>

      <TradeDetailDialog trade={selectedTrade} onClose={handleCloseTrade} />
    </>
  );
};

export default TradesTable;
