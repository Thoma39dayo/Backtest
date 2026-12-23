import { Skeleton } from '@client/src/components/ui/skeleton';

const FORM_FIELD_ROWS: number[] = [0, 1, 2, 3, 4];
const TABLE_ROWS: number[] = [0, 1, 2, 3, 4];

export const RunBacktestFormSkeleton = () => {
  return (
    <div
      className="rounded-lg border border-border bg-card p-5 shadow-sm"
      aria-hidden="true"
    >
      <div className="space-y-2">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {FORM_FIELD_ROWS.map((row: number) => (
          <div key={row} className="space-y-2">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>
    </div>
  );
};

export const BacktestsTableSkeleton = () => {
  return (
    <div
      className="mt-4 overflow-x-auto rounded-md border border-border"
      aria-hidden="true"
    >
      <div className="flex min-w-[960px] items-center gap-4 bg-muted/50 px-3 py-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-3 w-32" />
        <Skeleton className="ml-auto h-3 w-16" />
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-20" />
      </div>
      {TABLE_ROWS.map((row: number) => (
        <div
          key={row}
          className="flex min-w-[960px] items-center gap-4 border-t border-border px-3 py-3.5"
        >
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-14" />
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="ml-auto h-3.5 w-16" />
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5 w-14" />
          <Skeleton className="h-3.5 w-10" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      ))}
    </div>
  );
};
