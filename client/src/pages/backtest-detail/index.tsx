import { Link, useParams } from 'react-router-dom';
import { AlertCircle, AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
import { Button, buttonVariants } from '@client/src/components/ui/button';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import {
  ADJUSTMENT_METHOD_LABELS,
  EXECUTION_MODE_HINTS,
  SYNTHETIC_DATA_SOURCE,
  SYNTHETIC_LABEL,
  type BacktestRunDetail,
} from '@shared/api.interface';
import {
  engineVersionBadgeClass,
  executionModeBadgeClass,
  executionModeLabel,
} from '@client/src/pages/backtest/format';
import AccountingCard from './AccountingCard';
import BacktestDetailSkeleton from './BacktestDetailSkeleton';
import CostBreakdownCard from './CostBreakdownCard';
import EquityCurveCard from './EquityCurveCard';
import ExecutionAssumptionsCard from './ExecutionAssumptionsCard';
import MetricsGrid from './MetricsGrid';
import PeriodReturnsCard from './PeriodReturnsCard';
import TradesTable from './TradesTable';
import { statusBadgeClass, statusLabel } from './trade-format';
import { useBacktestDetail } from './useBacktestDetail';

const BacktestDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const query = useBacktestDetail(id);
  const detail: BacktestRunDetail | undefined = query.data;

  const handleRetry = (): void => {
    void query.refetch();
  };

  const renderError = (message: string) => (
    <div className="space-y-4">
      <header className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回测详情</h1>
        <div className="paper-rule mt-4" />
      </header>
      <Alert variant="destructive">
        <AlertCircle />
        <AlertDescription>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{message}</span>
            <div className="flex flex-wrap items-center gap-2">
              {id ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRetry}
                  disabled={query.isFetching}
                >
                  <RefreshCw
                    className={
                      query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'
                    }
                  />
                  重试
                </Button>
              ) : null}
              <Link
                to="/backtest"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                返回回测列表
              </Link>
            </div>
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );

  const renderDetail = (run: BacktestRunDetail) => {
    const warnings: string[] = run.warnings ?? [];
    const adjustmentLabel: string =
      ADJUSTMENT_METHOD_LABELS[run.adjustmentMethod] ?? run.adjustmentMethod;
    const isSynthetic: boolean = run.dataSource === SYNTHETIC_DATA_SOURCE;

    return (
      <>
        <header className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold">
                <span className="truncate">{run.strategyName}</span>
                <span className="tnum text-lg font-medium text-muted-foreground">
                  {run.symbol}
                </span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                回测区间{' '}
                <span className="tnum">
                  {fmtDate(run.startDate)} ~ {fmtDate(run.endDate)}
                </span>
              </p>
            </div>
            <Badge
              variant="outline"
              className={`rounded-sm ${statusBadgeClass(run.status)}`}
            >
              {statusLabel(run.status)}
            </Badge>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`tnum rounded-sm ${engineVersionBadgeClass(run.engineVersion)}`}
              title="引擎版本"
            >
              v{run.engineVersion}
            </Badge>
            <Badge
              variant="outline"
              className="tnum rounded-sm border-border bg-muted text-muted-foreground"
              title="策略版本"
            >
              策略 v{run.strategyVersion}
            </Badge>
            <Badge
              variant="outline"
              className={`rounded-sm ${executionModeBadgeClass(run.executionMode)}`}
              title={EXECUTION_MODE_HINTS[run.executionMode]}
            >
              {executionModeLabel(run.executionMode)}
            </Badge>
            <Badge
              variant="outline"
              className="rounded-sm border-border bg-muted text-muted-foreground"
            >
              数据源 {run.dataSource} · {adjustmentLabel}
            </Badge>
            {isSynthetic ? (
              <Badge
                variant="outline"
                className="rounded-sm border-warning/50 bg-warning/10 text-warning"
              >
                {SYNTHETIC_LABEL}
              </Badge>
            ) : null}
          </div>
          <div className="paper-rule mt-4" />
        </header>

        {run.status === 'failed' && run.errorMessage ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{run.errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {warnings.length > 0 ? (
          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle>回测提示</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4">
                {warnings.map((warning: string, index: number) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        <MetricsGrid detail={run} />
        {run.accounting ? (
          <AccountingCard
            initialCapital={run.initialCapital}
            finalEquity={run.finalEquity}
            accounting={run.accounting}
          />
        ) : null}
        <CostBreakdownCard detail={run} />
        <ExecutionAssumptionsCard detail={run} />
        {run.metrics ? <PeriodReturnsCard metrics={run.metrics} /> : null}
        <EquityCurveCard data={run.equityCurve} />
        <TradesTable trades={run.trades} />
      </>
    );
  };

  return (
    <div className="rise space-y-6">
      <Link
        to="/backtest"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        返回回测列表
      </Link>

      {query.isLoading ? <BacktestDetailSkeleton /> : null}

      {!query.isLoading && !id ? renderError('未找到该回测记录') : null}

      {!query.isLoading && id && query.error
        ? renderError(extractErrorMessage(query.error, '加载回测详情失败'))
        : null}

      {!query.isLoading && id && !query.error && !detail
        ? renderError('未找到该回测记录')
        : null}

      {!query.isLoading && id && !query.error && detail
        ? renderDetail(detail)
        : null}
    </div>
  );
};

export default BacktestDetailPage;
