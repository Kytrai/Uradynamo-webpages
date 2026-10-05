import { ActionForm } from "@/components/admin/ActionForm";
import { Card, PageHeader, inputClass, labelClass } from "@/components/admin/ui";
import { listRules } from "@/lib/admin/booking-admin";
import { formatTimeFi } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { addRuleAction, deleteRuleAction } from "../booking-actions";

export const metadata = { title: "Aukioloajat" };

const dayNames = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"];

export default async function OpeningHoursPage() {
  const rules = await listRules(getDb()!);
  return (
    <>
      <PageHeader
        title="Aukioloajat"
        lead="Viikoittaiset ajat, joina ajanvaraus on auki. Lisää samalle päivälle useampi aika, jos haluat tauon (esim. 9–12 ja 13–17)."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Viikko">
          <ul className="divide-y divide-line">
            {dayNames.map((name, i) => {
              const dayRules = rules.filter((r) => r.weekday === i + 1);
              return (
                <li key={name} className="py-3">
                  <p className="font-medium">{name}</p>
                  {dayRules.length === 0 ? (
                    <p className="text-ink-soft">Suljettu</p>
                  ) : (
                    <ul className="mt-1 space-y-2">
                      {dayRules.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {formatTimeFi(r.start)}–{formatTimeFi(r.end)}
                            {r.serviceName ? ` (vain ${r.serviceName})` : ""}
                          </span>
                          <ActionForm
                            action={deleteRuleAction}
                            submitLabel="Poista"
                            variant="secondary"
                            compact
                            confirm="Poistetaanko tämä aukioloaika?"
                          >
                            <input type="hidden" name="id" value={r.id} />
                          </ActionForm>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="Lisää aukioloaika">
          <ActionForm action={addRuleAction} submitLabel="Lisää" resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label htmlFor="rule-day" className={labelClass}>
                  Viikonpäivä
                </label>
                <select id="rule-day" name="weekday" className={inputClass} defaultValue="1">
                  {dayNames.map((n, i) => (
                    <option key={n} value={i + 1}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rule-start" className={labelClass}>
                  Alkaa
                </label>
                <input id="rule-start" name="start" type="time" step={300} required className={inputClass} />
              </div>
              <div>
                <label htmlFor="rule-end" className={labelClass}>
                  Päättyy
                </label>
                <input id="rule-end" name="end" type="time" step={300} required className={inputClass} />
              </div>
            </div>
          </ActionForm>
          <p className="mt-4 text-sm text-ink-soft">Muutokset eivät vaikuta jo tehtyihin varauksiin.</p>
        </Card>
      </div>
    </>
  );
}
