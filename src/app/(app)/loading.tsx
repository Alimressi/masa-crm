export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-label="Loading">
      <div className="h-8 w-56 rounded-lg bg-stone-200" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 rounded-xl bg-stone-200/70" />
        ))}
      </div>
      <div className="h-80 rounded-xl bg-stone-200/70" />
    </div>
  );
}
