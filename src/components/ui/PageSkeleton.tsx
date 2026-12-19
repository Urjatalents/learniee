/**
 * Generic loading placeholder shown by `loading.tsx` files while a route
 * streams in. Server component, no client JS. Colours are neutral so it
 * works inside every dashboard shell.
 */
export default function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      className="mx-auto w-full max-w-6xl animate-pulse space-y-5 px-4 py-6 sm:px-6"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-7 w-48 rounded-lg bg-gray-200/80" />
      <div className="h-4 w-72 max-w-full rounded bg-gray-200/60" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl bg-gray-200/60" />
        ))}
      </div>
      <div className="h-48 rounded-2xl bg-gray-200/50" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
