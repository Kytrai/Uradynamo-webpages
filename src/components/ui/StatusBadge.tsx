import { comingLabel } from "@/lib/services/status";

/** "Tulossa keväällä 2027" marker for a service that cannot be booked yet. Renders nothing otherwise. */
export function StatusBadge({ item, className = "" }: { item: { status: string; availableFrom: string }; className?: string }) {
  const label = comingLabel(item);
  if (!label) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-rose/60 bg-rose-soft px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-rose-text ${className}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rose" />
      {label}
    </span>
  );
}
