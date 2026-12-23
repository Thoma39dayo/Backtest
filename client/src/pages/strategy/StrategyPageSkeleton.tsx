import { Skeleton } from '@client/src/components/ui/skeleton';

const StrategyPageSkeleton = () => {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-32 rounded-md" />
        <Skeleton className="h-8 w-32 rounded-md" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6 rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3.5 w-24" />
          </div>
          <Skeleton className="h-4 w-72" />

          <div className="space-y-3">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-9 w-full max-w-md rounded-md" />
            <Skeleton className="h-20 w-full rounded-md" />
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <Skeleton className="h-4 w-24" />
            <div className="grid gap-4 sm:grid-cols-3">
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <Skeleton className="h-4 w-28" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <Skeleton className="h-4 w-24" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <Skeleton className="h-12 w-full rounded-md" />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Skeleton className="h-9 w-20 rounded-md" />
            <Skeleton className="h-9 w-28 rounded-md" />
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-border bg-card p-5">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-full" />
          <div className="space-y-3 pt-2">
            {[0, 1, 2, 3, 4, 5].map((index: number) => (
              <div key={index} className="flex gap-3">
                <Skeleton className="size-6 shrink-0 rounded-sm" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StrategyPageSkeleton;
