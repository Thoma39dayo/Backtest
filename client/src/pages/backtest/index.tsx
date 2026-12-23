import { useMemo, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { extractErrorMessage } from '@client/src/lib/api-error';
import type {
  BacktestRunSummary,
  Strategy,
  SymbolSummary,
} from '@shared/api.interface';
import BacktestListCard from './BacktestListCard';
import DeleteBacktestDialog from './DeleteBacktestDialog';
import RunBacktestCard from './RunBacktestCard';
import { RunBacktestFormSkeleton } from './BacktestSkeletons';
import {
  useBacktestsQuery,
  useStrategiesQuery,
  useSymbolsQuery,
} from './useBacktests';

const BacktestPage = () => {
  const strategiesQuery = useStrategiesQuery();
  const symbolsQuery = useSymbolsQuery();
  const backtestsQuery = useBacktestsQuery();

  const [deleteTarget, setDeleteTarget] = useState<BacktestRunSummary | null>(
    null,
  );

  const strategies: Strategy[] = useMemo<Strategy[]>(
    () => strategiesQuery.data ?? [],
    [strategiesQuery.data],
  );
  const symbols: SymbolSummary[] = useMemo<SymbolSummary[]>(
    () => symbolsQuery.data ?? [],
    [symbolsQuery.data],
  );

  const formLoading: boolean =
    strategiesQuery.isLoading || symbolsQuery.isLoading;
  const formHasError: boolean = Boolean(
    strategiesQuery.error ?? symbolsQuery.error,
  );
  const formErrorMessage: string = strategiesQuery.error
    ? extractErrorMessage(strategiesQuery.error, '加载策略列表失败')
    : extractErrorMessage(symbolsQuery.error, '加载标的数据失败');
  const formFetching: boolean =
    strategiesQuery.isFetching || symbolsQuery.isFetching;

  const handleRetryForm = (): void => {
    if (strategiesQuery.error) void strategiesQuery.refetch();
    if (symbolsQuery.error) void symbolsQuery.refetch();
  };

  return (
    <div className="rise space-y-6">
      <header className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回测</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          选择策略与标的区间运行单次回测，查看绩效指标、权益曲线与逐笔交易明细
        </p>
        <div className="paper-rule mt-4" />
      </header>

      <section id="run-backtest" className="scroll-mt-20">
        {formLoading ? <RunBacktestFormSkeleton /> : null}
        {!formLoading && formHasError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{formErrorMessage}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRetryForm}
                  disabled={formFetching}
                >
                  <RefreshCw
                    className={
                      formFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'
                    }
                  />
                  重试
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        ) : null}
        {!formLoading && !formHasError ? (
          <RunBacktestCard strategies={strategies} symbols={symbols} />
        ) : null}
      </section>

      <BacktestListCard onRequestDelete={setDeleteTarget} />

      <DeleteBacktestDialog
        target={deleteTarget}
        onClose={(): void => setDeleteTarget(null)}
      />
    </div>
  );
};

export default BacktestPage;
