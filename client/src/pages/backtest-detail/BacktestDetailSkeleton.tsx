import { Skeleton } from '@client/src/components/ui/skeleton';

const METRIC_CARDS: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const TRADE_ROWS: number[] = [0, 1, 2, 3, 4];

const BacktestDetailSkeleton = () => {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-48" />
          </div>
          <Skeleton className="h-5 w-16 rounded-sm" />
        </div>
        <div className="mt-4 h-1 w-full border-t-2 border-border" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {METRIC_CARDS.map((card: number) => (
          <div
            key={card}
            className="space-y-2 rounded-lg border border-border bg-card p-4 shadow-sm"
          >
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-5 w-24" />
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-3 w-32" />
        </div>
        <Skeleton className="h-[320px] w-full rounded-md" />
      </div>

      <div className="rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-4 w-56" />
          </div>
          <Skeleton className="h-3 w-20" />
        </div>
        <div className="mt-4 space-y-0 overflow-hidden rounded-md border border-border">
          <div className="flex items-center gap-4 bg-muted/50 px-3 py-3">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="ml-auto h-3 w-16" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-3 w-14" />
          </div>
          {TRADE_ROWS.map((row: number) => (
            <div
              key={row}
              className="flex items-center gap-4 border-t border-border px-3 py-3.5"
            >
              <Skeleton className="h-5 w-12 rounded-sm" />
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="ml-auto h-3.5 w-16" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-5 w-14 rounded-sm" />
              <Skeleton className="h-3.5 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default BacktestDetailSkeleton;
