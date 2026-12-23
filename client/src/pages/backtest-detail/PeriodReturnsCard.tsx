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
import { fmtSignedPct } from '@client/src/lib/format';
import type {
  AnnualReturn,
  MonthlyReturn,
  PerformanceMetrics,
} from '@shared/api.interface';
import { pnlToneClass } from './trade-format';

interface PeriodReturnsCardProps {
  metrics: PerformanceMetrics;
}

const PeriodReturnsCard = ({ metrics }: PeriodReturnsCardProps) => {
  const monthlyReturns: MonthlyReturn[] = metrics.monthlyReturns;
  const annualReturns: AnnualReturn[] = metrics.annualReturns;

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="font-display text-lg">月度 / 年度收益</CardTitle>
        <p className="text-sm text-muted-foreground">
          按自然月和自然年汇总的区间收益，用于观察收益的时间分布
        </p>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">月度收益</h3>
              <span className="text-xs text-muted-foreground">
                共 <span className="tnum">{monthlyReturns.length}</span> 个月
              </span>
            </div>
            {monthlyReturns.length > 0 ? (
              <div className="mt-2 max-h-96 overflow-y-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="sticky top-0 z-10 bg-muted text-xs text-muted-foreground">
                        月份
                      </TableHead>
                      <TableHead className="sticky top-0 z-10 bg-muted text-right text-xs text-muted-foreground">
                        收益率
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {monthlyReturns.map((item: MonthlyReturn) => (
                      <TableRow key={item.month}>
                        <TableCell className="tnum text-muted-foreground">
                          {item.month}
                        </TableCell>
                        <TableCell
                          className={`tnum text-right font-medium ${pnlToneClass(item.returnPct)}`}
                        >
                          {fmtSignedPct(item.returnPct)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="mt-2 rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                该区间不足一个月，没有月度收益记录
              </p>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">年度收益</h3>
              <span className="text-xs text-muted-foreground">
                共 <span className="tnum">{annualReturns.length}</span> 年
              </span>
            </div>
            {annualReturns.length > 0 ? (
              <div className="mt-2 max-h-96 overflow-y-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="sticky top-0 z-10 bg-muted text-xs text-muted-foreground">
                        年份
                      </TableHead>
                      <TableHead className="sticky top-0 z-10 bg-muted text-right text-xs text-muted-foreground">
                        收益率
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {annualReturns.map((item: AnnualReturn) => (
                      <TableRow key={item.year}>
                        <TableCell className="tnum text-muted-foreground">
                          {item.year}
                        </TableCell>
                        <TableCell
                          className={`tnum text-right font-medium ${pnlToneClass(item.returnPct)}`}
                        >
                          {fmtSignedPct(item.returnPct)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="mt-2 rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                该区间不足一年，没有年度收益记录
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default PeriodReturnsCard;
