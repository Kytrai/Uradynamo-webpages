import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { Card, PageHeader } from "@/components/admin/ui";
import { BOOKING_TIME_ZONE } from "@/content/booking";
import { calendarRange } from "@/lib/admin/booking-admin";
import { addDays, formatTimeFi, isValidDateString, isoWeekday, zonedParts } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { deleteExceptionAction } from "../booking-actions";
import { BlockForm } from "./BlockForm";

export const metadata = { title: "Kalenteri" };

const dayNames = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"];
const short = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;

export default async function CalendarPage({ searchParams }: PageProps<"/admin/kalenteri">) {
  const { viikko } = await searchParams;
  const today = zonedParts(new Date(), BOOKING_TIME_ZONE).date;
  const base = typeof viikko === "string" && isValidDateString(viikko) ? viikko : today;
  const monday = addDays(base, 1 - isoWeekday(base));
  const days = await calendarRange(getDb()!, monday, 7);

  return (
    <>
      <PageHeader
        title="Kalenteri"
        lead="Viikon varaukset, aukioloajat ja estetyt ajat. Estetty aika poistuu heti julkisesta ajanvarauksesta."
        actions={
          <>
            <Link href={`/admin/kalenteri?viikko=${addDays(monday, -7)}`} className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-4">
              ← Edellinen
            </Link>
            <Link href="/admin/kalenteri" className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-4">
              Tämä viikko
            </Link>
            <Link href={`/admin/kalenteri?viikko=${addDays(monday, 7)}`} className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-4">
              Seuraava →
            </Link>
          </>
        }
      />
      <p className="mb-4 font-medium">
        Viikko {short(monday)}–{short(addDays(monday, 6))}
        {monday.slice(0, 4)}
      </p>

      <ol className="grid gap-3 lg:grid-cols-7">
        {days.map((d) => {
          const wholeDayClosed = d.closed.some((c) => c.start === null);
          const isToday = d.date === today;
          return (
            <li
              key={d.date}
              className={`rounded-2xl border p-3 ${isToday ? "border-pine bg-pine-soft/40" : "border-line bg-white/70"}`}
              aria-label={`${dayNames[d.weekday - 1]} ${short(d.date)}`}
            >
              <p className="font-semibold">
                {dayNames[d.weekday - 1]} <span className="font-normal text-ink-soft">{short(d.date)}</span>
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {wholeDayClosed
                  ? "Suljettu"
                  : d.windows.length
                    ? d.windows.map((w) => `${formatTimeFi(w.start)}–${formatTimeFi(w.end)}`).join(", ")
                    : "Ei aukioloa"}
                {d.opened.length > 0 && " (poikkeusaukiolo)"}
              </p>

              {d.bookings.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {d.bookings.map((b) => (
                    <li key={b.id}>
                      <Link
                        href={`/admin/varaukset/${b.id}`}
                        className="block rounded-xl bg-pine px-3 py-2 text-sm text-paper hover:bg-pine-deep"
                      >
                        <span className="font-semibold">
                          {formatTimeFi(b.start)}–{formatTimeFi(b.end)}
                        </span>
                        <span className="block">{b.serviceName}</span>
                        <span className="block opacity-80">{b.customerName}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {d.closed.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {d.closed.map((c) => (
                    <li key={c.id} className="rounded-xl bg-rose-soft px-3 py-2 text-sm">
                      <span className="font-semibold">
                        Estetty {c.start ? `${formatTimeFi(c.start)}–${formatTimeFi(c.end!)}` : "koko päivä"}
                      </span>
                      {c.reason && <span className="block text-ink-soft">{c.reason}</span>}
                      <ActionForm action={deleteExceptionAction} submitLabel="Poista esto" variant="secondary" compact className="mt-2">
                        <input type="hidden" name="id" value={c.id} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Card title="Estä aika tai koko päivä">
          <BlockForm defaultDate={today} />
        </Card>
        <Card title="Muut asetukset">
          <ul className="space-y-2">
            <li>
              <Link href="/admin/aukioloajat" className="underline">
                Normaalit aukioloajat
              </Link>
            </li>
            <li>
              <Link href="/admin/poikkeuspaivat" className="underline">
                Poikkeuspäivät ja poikkeusaukiolot
              </Link>
            </li>
            <li>
              <Link href="/admin/palvelut" className="underline">
                Palvelut ja kestot
              </Link>
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
