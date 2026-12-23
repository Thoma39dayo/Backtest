import { LineChart } from 'lucide-react';

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import EquityCurveChart from '@client/src/components/charts/EquityCurveChart';
import type { EquityPoint } from '@shared/api.interface';

interface EquityCurveCardProps {
  data: EquityPoint[];
}

const EquityCurveCard = ({ data }: EquityCurveCardProps) => {
  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="font-display text-lg">权益曲线</CardTitle>
          <span className="text-xs text-muted-foreground">
            按交易日记录账户权益变化
          </span>
        </div>
      </CardHeader>
      <CardContent className="p-5 pt-2">
        {data.length > 0 ? (
          <EquityCurveChart data={data} />
        ) : (
          <Empty className="border border-dashed border-border p-6 md:p-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LineChart />
              </EmptyMedia>
              <EmptyTitle>暂无权益曲线</EmptyTitle>
              <EmptyDescription>
                该回测没有生成权益点位数据，可返回回测列表换一个区间重新运行
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
};

export default EquityCurveCard;
