import { GitCompareArrows, Play, Trash2 } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { cn } from '@client/src/lib/utils';
import { SYNTHETIC_LABEL, SYNTHETIC_SYMBOLS, type RegressionRunSummary } from '@shared/api.interface';
import {
  fmtDateTime,
  getRegressionStatusMeta,
  getWindowModeLabel,
  type RegressionStatusMeta,
} from './regression-display';

interface RegressionListProps {
  items: RegressionRunSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (run: RegressionRunSummary) => void;
  onStartRun: () => void;
}

const RegressionList = ({
  items,
  selectedId,
  onSelect,
  onDelete,
  onStartRun,
}: RegressionListProps) => {
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">回归记录</h2>
        <span className="tnum text-xs text-muted-foreground">
          共 {items.length} 条
        </span>
      </div>

      {items.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GitCompareArrows />
              </EmptyMedia>
              <EmptyTitle>还没有回归测试</EmptyTitle>
              <EmptyDescription>
                还没有运行过回归测试。选择策略、标的与窗口参数后运行，各窗口的回测结果会显示在这里
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" onClick={onStartRun}>
                <Play />
                去配置回归参数
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-md border border-border">
          {items.map((run: RegressionRunSummary) => {
            const selected: boolean = run.id === selectedId;
            const meta: RegressionStatusMeta = getRegressionStatusMeta(
              run.status,
            );
            return (
              <li
                key={run.id}
                className={cn(
                  'flex items-stretch transition-colors',
                  selected ? 'bg-accent' : 'hover:bg-muted/60',
                )}
              >
                <button
                  type="button"
                  onClick={(): void => onSelect(run.id)}
                  aria-pressed={selected}
                  className={cn(
                    'flex min-w-0 flex-1 items-start gap-3 border-l-2 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    selected ? 'border-l-primary' : 'border-l-transparent',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'truncate text-sm font-medium',
                          selected ? 'text-primary' : 'text-foreground',
                        )}
                      >
                        {run.strategyName}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-medium',
                          meta.className,
                        )}
                      >
                        {meta.label}
                      </span>
                      <span className="tnum inline-flex items-center rounded-sm border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        v{run.engineVersion}
                      </span>
                    </span>
                    <span className="tnum mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {run.symbol}
                        {SYNTHETIC_SYMBOLS.includes(run.symbol) ? ' · ' + SYNTHETIC_LABEL : ''}
                      </span>
                      <span>
                        窗口 {run.windowDays} 天 · 步长 {run.stepDays} 天
                      </span>
                      <span>{getWindowModeLabel(run.windowMode)}</span>
                      <span>{run.resultCount} 个窗口</span>
                      <span>{fmtDateTime(run.createdAt)}</span>
                    </span>
                  </span>
                </button>
                <div className="flex items-center pr-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`删除回归记录 ${run.strategyName} ${run.symbol} ${run.windowDays} 天窗口`}
                    onClick={(): void => onDelete(run)}
                    className="text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default RegressionList;
