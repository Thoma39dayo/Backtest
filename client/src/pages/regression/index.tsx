import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@client/src/components/ui/alert-dialog';
import { buttonVariants } from '@client/src/components/ui/button';
import { extractErrorMessage } from '@client/src/lib/api-error';
import type {
  CreateRegressionRequest,
  RegressionRunDetail,
  RegressionRunSummary,
  Strategy,
  SymbolSummary,
} from '@shared/api.interface';
import ErrorRetryAlert from './ErrorRetryAlert';
import RegressionDetail from './RegressionDetail';
import RegressionList from './RegressionList';
import RegressionRunForm from './RegressionRunForm';
import {
  RegressionDetailSkeleton,
  RegressionListSkeleton,
  RegressionRunFormSkeleton,
} from './RegressionSkeletons';
import {
  useCreateRegressionMutation,
  useDeleteRegressionMutation,
  useRegressionDetailQuery,
  useRegressionsQuery,
  useStrategiesQuery,
  useSymbolsQuery,
} from './useRegressionData';

const RegressionPage = () => {
  const strategiesQuery = useStrategiesQuery();
  const symbolsQuery = useSymbolsQuery();
  const regressionsQuery = useRegressionsQuery();
  const createMutation = useCreateRegressionMutation();
  const deleteMutation = useDeleteRegressionMutation();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RegressionRunSummary | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pendingSelectRef = useRef<string | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  const strategies: Strategy[] = useMemo<Strategy[]>(
    () => strategiesQuery.data ?? [],
    [strategiesQuery.data],
  );
  const symbols: SymbolSummary[] = useMemo<SymbolSummary[]>(
    () => symbolsQuery.data ?? [],
    [symbolsQuery.data],
  );
  const regressions: RegressionRunSummary[] = useMemo<RegressionRunSummary[]>(
    () => regressionsQuery.data ?? [],
    [regressionsQuery.data],
  );

  const detailQuery = useRegressionDetailQuery(selectedId);

  useEffect(() => {
    const pending: string | null = pendingSelectRef.current;
    if (pending !== null) {
      const pendingFound: boolean = regressions.some(
        (item: RegressionRunSummary): boolean => item.id === pending,
      );
      if (pendingFound) {
        pendingSelectRef.current = null;
        setSelectedId(pending);
      }
      return;
    }
    if (regressions.length === 0) {
      setSelectedId(null);
      return;
    }
    setSelectedId((current: string | null): string => {
      if (
        current &&
        regressions.some(
          (item: RegressionRunSummary): boolean => item.id === current,
        )
      ) {
        return current;
      }
      const first: RegressionRunSummary | undefined = regressions[0];
      if (first) return first.id;
      return current ?? '';
    });
  }, [regressions]);

  const handleSubmit = (dto: CreateRegressionRequest): void => {
    setSubmitError(null);
    createMutation.mutate(dto, {
      onSuccess: (created: RegressionRunDetail): void => {
        pendingSelectRef.current = created.id;
        setSelectedId(created.id);
        setSubmitError(null);
        toast.success('回归测试已完成');
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '运行回归测试失败');
        logger.error('运行回归测试失败', error);
        setSubmitError(message);
        toast.error(message);
      },
    });
  };

  const handleOpenDelete = (run: RegressionRunSummary): void => {
    setDeleteError(null);
    setDeleteTarget(run);
  };

  const handleDeleteDialogChange = (open: boolean): void => {
    if (!open) {
      setDeleteTarget(null);
      setDeleteError(null);
    }
  };

  const handleConfirmDelete = (): void => {
    if (!deleteTarget) return;
    const target: RegressionRunSummary = deleteTarget;
    setDeleteError(null);
    deleteMutation.mutate(target.id, {
      onSuccess: (): void => {
        toast.success('已删除回归测试记录');
        if (selectedId === target.id) {
          pendingSelectRef.current = null;
          setSelectedId(null);
        }
        setDeleteTarget(null);
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(
          error,
          '删除回归测试记录失败',
        );
        logger.error('删除回归测试记录失败', error);
        setDeleteError(message);
        toast.error(message);
      },
    });
  };

  const handleStartRun = (): void => {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderForm = () => {
    if (strategiesQuery.isLoading || symbolsQuery.isLoading) {
      return <RegressionRunFormSkeleton />;
    }
    if (strategiesQuery.error) {
      return (
        <ErrorRetryAlert
          message={extractErrorMessage(strategiesQuery.error, '加载策略列表失败')}
          retrying={strategiesQuery.isFetching}
          onRetry={(): void => {
            void strategiesQuery.refetch();
          }}
        />
      );
    }
    if (symbolsQuery.error) {
      return (
        <ErrorRetryAlert
          message={extractErrorMessage(symbolsQuery.error, '加载标的列表失败')}
          retrying={symbolsQuery.isFetching}
          onRetry={(): void => {
            void symbolsQuery.refetch();
          }}
        />
      );
    }
    return (
      <RegressionRunForm
        strategies={strategies}
        symbols={symbols}
        submitting={createMutation.isPending}
        errorMessage={submitError}
        onSubmit={handleSubmit}
      />
    );
  };

  const renderList = () => {
    if (regressionsQuery.isLoading) {
      return <RegressionListSkeleton />;
    }
    if (regressionsQuery.error) {
      return (
        <ErrorRetryAlert
          message={extractErrorMessage(
            regressionsQuery.error,
            '加载回归记录失败',
          )}
          retrying={regressionsQuery.isFetching}
          onRetry={(): void => {
            void regressionsQuery.refetch();
          }}
        />
      );
    }
    return (
      <RegressionList
        items={regressions}
        selectedId={selectedId}
        onSelect={(id: string): void => {
          pendingSelectRef.current = null;
          setSelectedId(id);
        }}
        onDelete={handleOpenDelete}
        onStartRun={handleStartRun}
      />
    );
  };

  const renderDetail = () => {
    if (selectedId === null) return null;
    if (detailQuery.isLoading) {
      return <RegressionDetailSkeleton />;
    }
    if (detailQuery.error) {
      return (
        <ErrorRetryAlert
          message={extractErrorMessage(detailQuery.error, '加载回归详情失败')}
          retrying={detailQuery.isFetching}
          onRetry={(): void => {
            void detailQuery.refetch();
          }}
        />
      );
    }
    if (!detailQuery.data) return null;
    return <RegressionDetail detail={detailQuery.data} />;
  };

  return (
    <div className="rise space-y-6">
      <header className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回归测试</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          在多个时间窗口上批量回测，对比策略稳定性
        </p>
        <div className="paper-rule mt-4" />
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div ref={formRef} className="scroll-mt-20">
          {renderForm()}
        </div>
        <div>{renderList()}</div>
      </div>

      {renderDetail()}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={handleDeleteDialogChange}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              删除回归记录
            </AlertDialogTitle>
            <AlertDialogDescription>
              确定删除「{deleteTarget?.strategyName ?? ''} ·{' '}
              {deleteTarget?.symbol ?? ''}」的回归测试记录吗？删除后无法恢复，该次各窗口的结果也会一并移除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              disabled={deleteMutation.isPending}
              onClick={(event: MouseEvent<HTMLButtonElement>): void => {
                event.preventDefault();
                handleConfirmDelete();
              }}
            >
              {deleteMutation.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default RegressionPage;
