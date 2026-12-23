import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
import { Button, buttonVariants } from '@client/src/components/ui/button';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import type { BacktestRunDetail } from '@shared/api.interface';
import BacktestDetailSkeleton from './BacktestDetailSkeleton';
import EquityCurveCard from './EquityCurveCard';
import MetricsGrid from './MetricsGrid';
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

      {!query.isLoading && id && !query.error && detail ? (
        <>
          <header className="pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-display flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold">
                  <span className="truncate">{detail.strategyName}</span>
                  <span className="tnum text-lg font-medium text-muted-foreground">
                    {detail.symbol}
                  </span>
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  回测区间{' '}
                  <span className="tnum">
                    {fmtDate(detail.startDate)} ~ {fmtDate(detail.endDate)}
                  </span>
                </p>
              </div>
              <Badge
                variant="outline"
                className={`rounded-sm ${statusBadgeClass(detail.status)}`}
              >
                {statusLabel(detail.status)}
              </Badge>
            </div>
            <div className="paper-rule mt-4" />
          </header>

          {detail.status === 'failed' && detail.errorMessage ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{detail.errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <MetricsGrid detail={detail} />
          <EquityCurveCard data={detail.equityCurve} />
          <TradesTable trades={detail.trades} />
        </>
      ) : null}
    </div>
  );
};

export default BacktestDetailPage;
