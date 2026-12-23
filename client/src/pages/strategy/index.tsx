import { useMemo, useState, type MouseEvent } from 'react';
import {
  AlertCircle,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { Button, buttonVariants } from '@client/src/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { Tabs, TabsList, TabsTrigger } from '@client/src/components/ui/tabs';
import { extractErrorMessage } from '@client/src/lib/api-error';
import type {
  CreateStrategyRequest,
  Strategy,
  UpdateStrategyRequest,
} from '@shared/api.interface';
import CreateStrategyDialog from './CreateStrategyDialog';
import StrategyForm from './StrategyForm';
import StrategyPageSkeleton from './StrategyPageSkeleton';
import StrategyRuleSummary from './StrategyRuleSummary';
import {
  useCreateStrategy,
  useDeleteStrategy,
  useStrategiesQuery,
  useUpdateStrategy,
} from './useStrategies';

const DefaultMarker = () => (
  <span className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
    默认
  </span>
);

const StrategyPage = () => {
  const query = useStrategiesQuery();
  const updateMutation = useUpdateStrategy();
  const createMutation = useCreateStrategy();
  const deleteMutation = useDeleteStrategy();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Strategy | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const strategies: Strategy[] = useMemo<Strategy[]>(
    () => query.data ?? [],
    [query.data],
  );

  const selectedStrategy: Strategy | null = useMemo<Strategy | null>(() => {
    if (strategies.length === 0) return null;
    const byId = strategies.find(
      (item: Strategy): boolean => item.id === selectedId,
    );
    if (byId) return byId;
    return (
      strategies.find((item: Strategy): boolean => item.isDefault) ??
      strategies[0] ??
      null
    );
  }, [strategies, selectedId]);

  const handleRetry = (): void => {
    void query.refetch();
  };

  const handleSelect = (value: string): void => {
    setSelectedId(value);
    setFormError(null);
  };

  const handleOpenCreate = (): void => {
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateOpenChange = (open: boolean): void => {
    setCreateOpen(open);
    if (!open) {
      setCreateError(null);
    }
  };

  const handleCreate = (dto: CreateStrategyRequest): void => {
    setCreateError(null);
    createMutation.mutate(dto, {
      onSuccess: (created: Strategy): void => {
        setCreateOpen(false);
        setSelectedId(created.id);
        setFormError(null);
        toast.success(`已创建策略「${created.name}」`);
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '创建策略失败');
        setCreateError(message);
        toast.error(message);
      },
    });
  };

  const handleSave = (
    strategy: Strategy,
    dto: UpdateStrategyRequest,
  ): void => {
    setFormError(null);
    updateMutation.mutate(
      { id: strategy.id, dto },
      {
        onSuccess: (): void => {
          setFormError(null);
          toast.success('策略参数已保存');
        },
        onError: (error: unknown): void => {
          const message: string = extractErrorMessage(error, '保存策略失败');
          setFormError(message);
          toast.error(message);
        },
      },
    );
  };

  const handleOpenDelete = (strategy: Strategy): void => {
    setDeleteError(null);
    setDeleteTarget(strategy);
  };

  const handleDeleteDialogChange = (open: boolean): void => {
    if (!open) {
      setDeleteTarget(null);
      setDeleteError(null);
    }
  };

  const handleConfirmDelete = (): void => {
    if (!deleteTarget) return;
    const target: Strategy = deleteTarget;
    setDeleteError(null);
    deleteMutation.mutate(target.id, {
      onSuccess: (): void => {
        toast.success(`已删除策略「${target.name}」`);
        if (selectedId === target.id) {
          setSelectedId(null);
        }
        setFormError(null);
        setDeleteTarget(null);
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '删除策略失败');
        setDeleteError(message);
        toast.error(message);
      },
    });
  };

  const renderContent = () => {
    if (query.isLoading) {
      return <StrategyPageSkeleton />;
    }

    if (query.error) {
      return (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {extractErrorMessage(query.error, '加载策略列表失败')}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRetry}
                disabled={query.isFetching}
              >
                <RefreshCw
                  className={query.isFetching ? 'animate-spin' : undefined}
                />
                重试
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      );
    }

    if (strategies.length === 0 || !selectedStrategy) {
      return (
        <div className="rounded-lg border border-dashed border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SlidersHorizontal />
              </EmptyMedia>
              <EmptyTitle>还没有策略配置</EmptyTitle>
              <EmptyDescription>
                新建一个策略后，就可以调整均线、过滤与风控参数，并用于回测与回归测试
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" onClick={handleOpenCreate}>
                <Plus />
                新建策略
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }

    const deleteDisabled: boolean =
      selectedStrategy.isDefault || deleteMutation.isPending;

    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {strategies.length > 1 ? (
            <Tabs value={selectedStrategy.id} onValueChange={handleSelect}>
              <TabsList className="h-auto flex-wrap justify-start gap-1 bg-muted p-1">
                {strategies.map((item: Strategy) => (
                  <TabsTrigger
                    key={item.id}
                    value={item.id}
                    className="h-7 flex-none gap-1.5 px-3 text-[13px] transition-colors data-[state=active]:border-primary/40 data-[state=active]:bg-accent data-[state=active]:text-primary"
                  >
                    <span className="max-w-[14rem] truncate">{item.name}</span>
                    {item.isDefault ? <DefaultMarker /> : null}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-medium">
                {selectedStrategy.name}
              </span>
              {selectedStrategy.isDefault ? <DefaultMarker /> : null}
            </div>
          )}

          <span
            title={
              selectedStrategy.isDefault ? '默认策略不可删除' : undefined
            }
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(): void => handleOpenDelete(selectedStrategy)}
              disabled={deleteDisabled}
              className="text-destructive hover:border-destructive/50 hover:bg-destructive/5"
            >
              <Trash2 />
              删除策略
            </Button>
          </span>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <StrategyForm
            key={`${selectedStrategy.id}:${selectedStrategy.updatedAt}`}
            strategy={selectedStrategy}
            saving={updateMutation.isPending}
            errorMessage={formError}
            onSubmit={(dto: UpdateStrategyRequest): void =>
              handleSave(selectedStrategy, dto)
            }
          />
          <aside className="lg:sticky lg:top-20">
            <StrategyRuleSummary />
          </aside>
        </div>
      </>
    );
  };

  return (
    <div className="rise space-y-6">
      <header className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold">策略配置</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              配置 Martin Luk 回调策略的均线、过滤与风控参数，保存后可用于回测与回归测试
            </p>
          </div>
          <Button type="button" onClick={handleOpenCreate}>
            <Plus />
            新建策略
          </Button>
        </div>
        <div className="paper-rule mt-4" />
      </header>

      {renderContent()}

      <CreateStrategyDialog
        open={createOpen}
        onOpenChange={handleCreateOpenChange}
        creating={createMutation.isPending}
        errorMessage={createError}
        onCreate={handleCreate}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={handleDeleteDialogChange}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              删除策略
            </AlertDialogTitle>
            <AlertDialogDescription>
              确定删除策略「{deleteTarget?.name ?? ''}」吗？删除后无法恢复，请确认不再需要这组参数。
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

export default StrategyPage;
