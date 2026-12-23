import { Skeleton } from '@client/src/components/ui/skeleton';

const SKELETON_ROWS: number[] = [0, 1, 2, 3, 4, 5];

export const RegressionRunFormSkeleton = () => {
  return (
    <div
      className="space-y-4 rounded-lg border border-border bg-card p-5"
      aria-hidden="true"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-3.5 w-48" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-9 w-full rounded-md" />
          <Skeleton className="h-9 w-full rounded-md" />
        </div>
        <Skeleton className="h-9 w-full rounded-md" />
      </div>
      <Skeleton className="h-9 w-full rounded-md" />
    </div>
  );
};

export const RegressionListSkeleton = () => {
  return (
    <div
      className="space-y-3 rounded-lg border border-border bg-card p-5"
      aria-hidden="true"
    >
      <Skeleton className="h-5 w-24" />
      {SKELETON_ROWS.map((index: number) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-md border border-border p-3"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="size-8 rounded-md" />
        </div>
      ))}
    </div>
  );
};

export const RegressionDetailSkeleton = () => {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="space-y-4 rounded-lg border border-border bg-card p-5">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-3.5 w-72" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {SKELETON_ROWS.map((index: number) => (
            <Skeleton key={index} className="h-16 w-full rounded-md" />
          ))}
        </div>
      </div>
      <div className="space-y-4 rounded-lg border border-border bg-card p-5">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-[320px] w-full rounded-md" />
      </div>
      <div className="space-y-3 rounded-lg border border-border bg-card p-5">
        <Skeleton className="h-5 w-32" />
        {SKELETON_ROWS.map((index: number) => (
          <Skeleton key={index} className="h-10 w-full rounded-md" />
        ))}
      </div>
    </div>
  );
};
