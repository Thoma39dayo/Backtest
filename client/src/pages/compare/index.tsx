import { useMemo, useState } from 'react';
import { AlertCircle, LineChart, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button, buttonVariants } from '@client/src/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { extractErrorMessage } from '@client/src/lib/api-error';
import type {
  CompareBenchmarksRequest,
  CompareBenchmarksResponse,
  ComparisonRow,
  Strategy,
  SymbolSummary,
} from '@shared/api.interface';
import CompareForm from './CompareForm';
import CompareTable from './CompareTable';
import { CompareFormSkeleton, CompareTableSkeleton } from './CompareSkeletons';
import {
  useCompareBenchmarksMutation,
  useCompareStrategiesQuery,
  useCompareSymbolsQuery,
} from './useCompare';

interface QueryErrorAlertProps {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}

const QueryErrorAlert = ({
  message,
  retrying,
  onRetry,
}: QueryErrorAlertProps) => {
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{message}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            disabled={retrying}
          >
            <RefreshCw className={retrying ? 'animate-spin' : undefined} />
            重试
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
};

const ComparePage = () => {
  const strategiesQuery = useCompareStrategiesQuery();
  const symbolsQuery = useCompareSymbolsQuery();
  const compareMutation = useCompareBenchmarksMutation();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const strategies: Strategy[] = useMemo<Strategy[]>(
    () => strategiesQuery.data ?? [],
    [strategiesQuery.data],
  );
  const symbols: SymbolSummary[] = useMemo<SymbolSummary[]>(
    () => symbolsQuery.data ?? [],
    [symbolsQuery.data],
  );

  const handleSubmit = (dto: CompareBenchmarksRequest): void => {
    setSubmitError(null);
    compareMutation.mutate(dto, {
      onSuccess: (): void => {
        setSubmitError(null);
        toast.success('基准对比已完成');
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '运行基准对比失败');
        logger.error('运行基准对比失败', error);
        setSubmitError(message);
        toast.error(message);
      },
    });
  };

  const renderForm = () => {
    if (strategiesQuery.isLoading || symbolsQuery.isLoading) {
      return <CompareFormSkeleton />;
    }
    if (strategiesQuery.error) {
      return (
        <QueryErrorAlert
          message={extractErrorMessage(
            strategiesQuery.error,
            '加载策略列表失败',
          )}
          retrying={strategiesQuery.isFetching}
          onRetry={(): void => {
            void strategiesQuery.refetch();
          }}
        />
      );
    }
    if (symbolsQuery.error) {
      return (
        <QueryErrorAlert
          message={extractErrorMessage(symbolsQuery.error, '加载标的列表失败')}
          retrying={symbolsQuery.isFetching}
          onRetry={(): void => {
            void symbolsQuery.refetch();
          }}
        />
      );
    }
    return (
      <CompareForm
        strategies={strategies}
        symbols={symbols}
        submitting={compareMutation.isPending}
        errorMessage={submitError}
        onSubmit={handleSubmit}
      />
    );
  };

  const result: CompareBenchmarksResponse | undefined = compareMutation.data;

  const renderResult = () => {
    if (compareMutation.isPending) {
      return <CompareTableSkeleton />;
    }
    if (!result) {
      return (
        <div className="rounded-lg border border-dashed border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LineChart />
              </EmptyMedia>
              <EmptyTitle>尚未运行基准对比</EmptyTitle>
              <EmptyDescription>
                先在上方选择策略、标的与测试区间，点击「运行基准对比」后，这里会展示各标的与买入持有、SPY、QQQ 的同区间收益对比
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      );
    }

    const rows: ComparisonRow[] = result.rows;
    return (
      <section className="space-y-3 rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">对比结果</h2>
          <span className="tnum text-xs text-muted-foreground">
            共 {rows.length} 个标的
          </span>
        </div>

        {result.benchmarkStartDate && result.benchmarkEndDate ? (
          <p className="tnum text-xs text-muted-foreground">
            请求区间：{result.benchmarkStartDate} ~ {result.benchmarkEndDate}
            （SPY / QQQ 按每行实际起止日计算，缺端点时显示 N/A）
          </p>
        ) : null}

        {result.warnings.length > 0 ? (
          <Alert variant="warning">
            <AlertCircle />
            <AlertDescription>
              <ul className="space-y-1">
                {result.warnings.map((warning: string, index: number) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {result.missingBenchmarks.length > 0 ? (
          <Alert variant="warning">
            <AlertCircle />
            <AlertDescription>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  缺少 {result.missingBenchmarks.join(' / ')}{' '}
                  基准行情数据，对比表中对应基准收益留空。请先到数据管理下载基准行情后重新运行。
                </span>
                <Link
                  to="/data"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  前往数据管理
                </Link>
              </div>
            </AlertDescription>
          </Alert>
        ) : null}

        {rows.length > 0 ? (
          <CompareTable rows={rows} />
        ) : (
          <div className="rounded-md border border-dashed border-border">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LineChart />
                </EmptyMedia>
                <EmptyTitle>没有可对比的结果</EmptyTitle>
                <EmptyDescription>
                  这次对比没有返回任何标的的结果，检查标的与测试区间后重新运行
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="rise space-y-6">
      <header className="pb-4">
        <h1 className="font-display text-2xl font-semibold">基准对比</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          多标的批量回测与买入持有、SPY、QQQ 同区间对比
        </p>
        <div className="paper-rule mt-4" />
      </header>

      {renderForm()}
      {renderResult()}
    </div>
  );
};

export default ComparePage;
