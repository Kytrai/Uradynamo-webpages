import { ActionForm } from "@/components/admin/ActionForm";
import { Card, PageHeader, inputClass, labelClass } from "@/components/admin/ui";
import { getBookingSettings } from "@/lib/admin/booking-admin";
import { getDb } from "@/lib/db";
import { saveBookingSettingsAction } from "../booking-actions";

export const metadata = { title: "Ajanvarauksen säännöt" };

export default async function BookingSettingsPage() {
  const s = await getBookingSettings(getDb()!);
  return (
    <>
      <PageHeader title="Ajanvarauksen säännöt" lead="Kaikki ajat ovat Suomen aikaa (Europe/Helsinki)." />
      <Card className="max-w-2xl">
        <ActionForm action={saveBookingSettingsAction} submitLabel="Tallenna">
          <div className="grid gap-5">
            <div>
              <label htmlFor="notice" className={labelClass}>
                Varaus viimeistään (tuntia ennen alkua)
              </label>
              <input id="notice" name="minNoticeHours" type="number" min={0} max={720} step={0.5} defaultValue={s.minNoticeMinutes / 60} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ahead" className={labelClass}>
                Kuinka pitkälle eteenpäin voi varata (päivää)
              </label>
              <input id="ahead" name="maxDaysAhead" type="number" min={1} max={365} defaultValue={s.maxDaysAhead} className={inputClass} />
            </div>
            <div>
              <label htmlFor="step" className={labelClass}>
                Aloitusaikojen väli
              </label>
              <select id="step" name="slotStepMinutes" defaultValue={String(s.slotStepMinutes)} className={inputClass}>
                {[15, 20, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m === 60 ? "Tasatunnein" : `${m} minuutin välein`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}
