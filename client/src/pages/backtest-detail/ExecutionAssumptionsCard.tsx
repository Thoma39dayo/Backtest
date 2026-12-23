import { AlertTriangle, Info } from 'lucide-react';

import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  EXECUTION_MODE_HINTS,
  EXECUTION_MODE_LABELS,
  type BacktestRunDetail,
  type ExecutionAssumptions,
} from '@shared/api.interface';

interface ExecutionAssumptionsCardProps {
  detail: BacktestRunDetail;
}

interface AssumptionRow {
  label: string;
  value: string;
}

const ExecutionAssumptionsCard = ({
  detail,
}: ExecutionAssumptionsCardProps) => {
  const assumptions: ExecutionAssumptions | null = detail.executionAssumptions;

  const rows: AssumptionRow[] = assumptions
    ? [
        {
          label: '执行模式',
          value: EXECUTION_MODE_LABELS[assumptions.mode] ?? assumptions.mode,
        },
        {
          label: '成交时点',
          value: assumptions.fillsAt,
        },
        {
          label: '同 K 线止损 / 减仓',
          value: assumptions.stopAndTrimSameBar,
        },
        {
          label: '跳空处理',
          value: assumptions.gapRule,
        },
        {
          label: '入场止损',
          value: assumptions.entryStopRule,
        },
        {
          label: '最后一根 K 线',
          value: assumptions.finalBarRule,
        },
        {
          label: '成本模型',
          value: assumptions.costModel,
        },
      ]
    : [];

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="font-display text-lg">执行假设</CardTitle>
        <p className="text-sm text-muted-foreground">
          本次回测的成交时点、跳空与止损处理规则，以及所使用的数据集指纹
        </p>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        {assumptions ? (
          <>
            {assumptions.mode === 'same_close' ? (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertDescription>
                  {EXECUTION_MODE_HINTS.same_close}
                </AlertDescription>
              </Alert>
            ) : null}
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {rows.map((row: AssumptionRow) => (
                <div key={row.label} className="space-y-0.5">
                  <dt className="text-xs text-muted-foreground">
                    {row.label}
                  </dt>
                  <dd className="text-sm break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <div className="flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>V1.0 历史记录，未保存执行假设</span>
          </div>
        )}

        <dl className="grid gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-2">
          <div className="space-y-0.5">
            <dt className="text-xs text-muted-foreground">预热 K 线数</dt>
            <dd className="tnum text-sm">{detail.warmupBars} 根</dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-xs text-muted-foreground">数据集校验和</dt>
            <dd className="tnum text-sm break-all">
              {detail.datasetChecksum || 'N/A'}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
};

export default ExecutionAssumptionsCard;
