export default function Loading() {
  return (
    <div className="p-4 sm:p-6">
      <div className="space-y-4">
        <div className="h-6 w-40 animate-pulse rounded bg-[var(--muted)]" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-lg bg-[var(--muted)]"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-lg bg-[var(--muted)]" />
      </div>
    </div>
  );
}
