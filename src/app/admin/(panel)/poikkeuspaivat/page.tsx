import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Card, PageHeader, inputClass, labelClass } from "@/components/admin/ui";
import { listUpcomingExceptions } from "@/lib/admin/booking-admin";
import { formatDateFi, formatTimeFi } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { deleteExceptionAction, openTimeAction } from "../booking-actions";
import { BlockForm } from "../kalenteri/BlockForm";

export const metadata = { title: "Poikkeuspäivät" };

export default async function ExceptionsPage() {
  const rows = await listUpcomingExceptions(getDb()!);
  return (
    <>
      <PageHeader
        title="Poikkeuspäivät"
        lead="Lomat, estetyt ajat ja poikkeavat aukioloajat. Poikkeusaukiolo korvaa kyseisen päivän normaalit aukioloajat."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Tulevat poikkeukset">
          {rows.length === 0 ? (
            <p className="text-ink-soft">Ei poikkeuksia.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{formatDateFi(r.date)}</p>
                    <p className="text-ink-soft">
                      {r.kind === "closed" ? <Badge tone="rose">Estetty</Badge> : <Badge tone="green">Poikkeusaukiolo</Badge>}{" "}
                      {r.start ? `${formatTimeFi(r.start)}–${formatTimeFi(r.end!)}` : "koko päivä"}
                      {r.reason ? ` · ${r.reason}` : ""}
                    </p>
                  </div>
                  <ActionForm action={deleteExceptionAction} submitLabel="Poista" variant="secondary" compact>
                    <input type="hidden" name="id" value={r.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Estä aika tai koko päivä (esim. loma)">
            <BlockForm defaultDate="" />
          </Card>
          <Card title="Lisää poikkeusaukiolo">
            <ActionForm action={openTimeAction} submitLabel="Lisää poikkeusaukiolo" resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label htmlFor="open-date" className={labelClass}>
                    Päivä
                  </label>
                  <input id="open-date" name="date" type="date" required className={inputClass} />
                </div>
                <div>
                  <label htmlFor="open-start" className={labelClass}>
                    Alkaa
                  </label>
                  <input id="open-start" name="start" type="time" step={300} required className={inputClass} />
                </div>
                <div>
                  <label htmlFor="open-end" className={labelClass}>
                    Päättyy
                  </label>
                  <input id="open-end" name="end" type="time" step={300} required className={inputClass} />
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="open-reason" className={labelClass}>
                    Muistiinpano (valinnainen)
                  </label>
                  <input id="open-reason" name="reason" maxLength={200} className={inputClass} />
                </div>
              </div>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
