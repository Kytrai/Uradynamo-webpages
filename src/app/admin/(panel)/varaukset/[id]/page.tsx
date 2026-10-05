import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Card, PageHeader, emailKindLabels, emailStatusLabels, inputClass, labelClass, statusLabels } from "@/components/admin/ui";
import { bookingEmails, bookingEventsFor, getBooking } from "@/lib/admin/booking-admin";
import { canCancel } from "@/lib/booking/cancellation";
import { formatDateFi, formatTimeFi } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { cancelBookingAction, retryEmailAction } from "../../booking-actions";

export const metadata = { title: "Varauksen tiedot" };

const eventLabels: Record<string, string> = {
  "booking.created": "Varaus tehtiin verkossa",
  "booking.idempotent_replay": "Sama varauspyyntö toistui (ei uutta varausta)",
  "booking.cancelled": "Varaus peruttiin",
  "email.sent": "Viesti lähetetty",
  "email.retry_scheduled": "Viestin lähetys epäonnistui – uusi yritys ajastettu",
  "email.failed": "Viestin lähetys epäonnistui lopullisesti",
  "email.manual_retry": "Viestin uudelleenlähetys käynnistetty",
};

const fmtStamp = (s: string | null) => (s ? `${formatDateFi(s.slice(0, 10))} klo ${formatTimeFi(s.slice(11, 16))}` : "–");

export default async function BookingDetailPage({ params }: PageProps<"/admin/varaukset/[id]">) {
  const { id } = await params;
  const sql = getDb()!;
  const booking = await getBooking(sql, id);
  if (!booking) notFound();
  const [emails, events] = await Promise.all([bookingEmails(sql, id), bookingEventsFor(sql, id)]);
  const cancellable = canCancel({ status: booking.status, startsAt: new Date(booking.startsAt) });

  return (
    <>
      <Link href="/admin/varaukset" className="mb-4 inline-block text-ink-soft underline">
        ← Varaukset
      </Link>
      <PageHeader
        title={`${booking.serviceName}`}
        lead={
          <>
            {formatDateFi(booking.date)} klo {formatTimeFi(booking.startTime)}–{formatTimeFi(booking.endTime)}{" "}
            <Badge tone={statusLabels[booking.status].tone}>{statusLabels[booking.status].label}</Badge>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Asiakas">
          <dl className="grid gap-3 sm:grid-cols-3">
            <dt className="text-ink-soft">Nimi</dt>
            <dd className="sm:col-span-2">{booking.customerName}</dd>
            <dt className="text-ink-soft">Sähköposti</dt>
            <dd className="break-all sm:col-span-2">
              <a href={`mailto:${booking.customerEmail}`} className="underline">
                {booking.customerEmail}
              </a>
            </dd>
            <dt className="text-ink-soft">Puhelin</dt>
            <dd className="sm:col-span-2">
              {booking.customerPhone ? (
                <a href={`tel:${booking.customerPhone.replace(/\s/g, "")}`} className="underline">
                  {booking.customerPhone}
                </a>
              ) : (
                "–"
              )}
            </dd>
            <dt className="text-ink-soft">Lisätiedot</dt>
            <dd className="whitespace-pre-wrap break-words sm:col-span-2">{booking.notes || "–"}</dd>
            <dt className="text-ink-soft">Varattu</dt>
            <dd className="sm:col-span-2">
              {fmtStamp(booking.createdAt)} ({booking.source === "web" ? "verkossa" : "ylläpito"})
            </dd>
            {booking.cancelledAt && (
              <>
                <dt className="text-ink-soft">Peruttu</dt>
                <dd className="sm:col-span-2">
                  {fmtStamp(booking.cancelledAt)}
                  {booking.cancelReason ? ` – ${booking.cancelReason}` : ""}
                </dd>
              </>
            )}
          </dl>
        </Card>

        <Card title="Viestit">
          <ul className="divide-y divide-line">
            {emails.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{emailKindLabels[e.kind]}</p>
                  <p className="text-sm text-ink-soft">
                    <Badge tone={emailStatusLabels[e.status].tone}>{emailStatusLabels[e.status].label}</Badge>{" "}
                    {e.status === "sent" ? fmtStamp(e.sentAt) : `${e.attempts} yritystä`}
                    {e.status === "pending" && e.attempts > 0 ? ` · seuraava yritys ${fmtStamp(e.nextAttemptAt)}` : ""}
                  </p>
                </div>
                {(e.status === "failed" || (e.status === "pending" && e.attempts > 0)) && (
                  <ActionForm action={retryEmailAction} submitLabel="Lähetä nyt" variant="secondary" compact>
                    <input type="hidden" name="id" value={e.id} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Card>

        {cancellable.ok && (
          <Card title="Peru varaus">
            <ActionForm
              action={cancelBookingAction}
              submitLabel="Peru varaus"
              confirm="Haluatko varmasti perua tämän varauksen?"
            >
              <input type="hidden" name="id" value={booking.id} />
              <label htmlFor="reason" className={labelClass}>
                Syy (näkyy asiakkaalle peruutusilmoituksessa, valinnainen)
              </label>
              <input id="reason" name="reason" maxLength={200} className={inputClass} />
              <label className="mt-4 flex min-h-11 items-center gap-3">
                <input type="checkbox" name="notify" defaultChecked className="h-5 w-5 accent-[var(--color-pine)]" />
                Lähetä asiakkaalle peruutusilmoitus sähköpostilla
              </label>
            </ActionForm>
          </Card>
        )}

        <Card title="Tapahtumat">
          <ol className="space-y-2 text-[0.95rem]">
            {events.map((e) => (
              <li key={e.id} className="flex flex-col sm:flex-row sm:gap-3">
                <span className="shrink-0 text-ink-soft">{fmtStamp(e.createdAt)}</span>
                <span>{eventLabels[e.type] ?? e.type}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
