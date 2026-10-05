import Link from "next/link";
import { Badge, PageHeader, statusLabels } from "@/components/admin/ui";
import { listBookings, type BookingFilter } from "@/lib/admin/booking-admin";
import { formatDateFi, formatTimeFi } from "@/lib/booking/time";
import { getDb } from "@/lib/db";

export const metadata = { title: "Varaukset" };

const filters: { key: BookingFilter; label: string }[] = [
  { key: "upcoming", label: "Tulevat" },
  { key: "past", label: "Menneet" },
  { key: "cancelled", label: "Perutut" },
  { key: "all", label: "Kaikki" },
];

export default async function BookingsPage({ searchParams }: PageProps<"/admin/varaukset">) {
  const { nayta } = await searchParams;
  const filter = filters.find((f) => f.key === nayta)?.key ?? "upcoming";
  const bookings = await listBookings(getDb()!, filter);
  return (
    <>
      <PageHeader title="Varaukset" />
      <nav aria-label="Rajaa varauksia" className="mb-6 flex flex-wrap gap-2">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={`/admin/varaukset?nayta=${f.key}`}
            aria-current={f.key === filter ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-4 aria-[current=page]:border-pine aria-[current=page]:bg-pine aria-[current=page]:text-paper"
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {bookings.length === 0 ? (
        <p className="text-ink-soft">Ei varauksia.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white/70">
          {bookings.map((b) => (
            <li key={b.id}>
              <Link
                href={`/admin/varaukset/${b.id}`}
                className="grid gap-1 p-4 hover:bg-paper-deep/50 sm:grid-cols-12 sm:items-center sm:gap-4"
              >
                <span className="font-medium sm:col-span-4">
                  {formatDateFi(b.date)} klo {formatTimeFi(b.startTime)}–{formatTimeFi(b.endTime)}
                </span>
                <span className="sm:col-span-3">{b.serviceName}</span>
                <span className="text-ink-soft sm:col-span-3">{b.customerName}</span>
                <span className="sm:col-span-2 sm:text-right">
                  <Badge tone={statusLabels[b.status].tone}>{statusLabels[b.status].label}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
