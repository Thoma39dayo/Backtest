import { Skeleton } from '@client/src/components/ui/skeleton';

const TABLE_ROWS: number[] = [0, 1, 2, 3, 4];

export const CompareFormSkeleton = () => {
  return (
    <div
      className="space-y-4 rounded-lg border border-border bg-card p-5"
      aria-hidden="true"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-3.5 w-64" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
      </div>
      <Skeleton className="h-32 w-full rounded-md" />
      <Skeleton className="h-9 w-full rounded-md" />
    </div>
  );
};

export const CompareTableSkeleton = () => {
  return (
    <div
      className="space-y-3 rounded-lg border border-border bg-card p-5"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-3.5 w-20" />
      </div>
      <Skeleton className="h-9 w-full rounded-md" />
      {TABLE_ROWS.map((index: number) => (
        <Skeleton key={index} className="h-12 w-full rounded-md" />
      ))}
    </div>
  );
};
