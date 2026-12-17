/** Loading skeleton block (Phase 5). */
export default function Skeleton({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800 ${className}`}
    />
  );
}

export function StatCardsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading statistics">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[118px]" />
      ))}
    </div>
  );
}

export function CardSkeleton({ className = "h-56" }) {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className={className} />
    </div>
  );
}
