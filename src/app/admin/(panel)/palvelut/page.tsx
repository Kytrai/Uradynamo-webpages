import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Card, PageHeader, inputClass, labelClass } from "@/components/admin/ui";
import { listAllServices, type AdminService } from "@/lib/admin/booking-admin";
import { getDb } from "@/lib/db";
import { saveServiceAction } from "../booking-actions";

export const metadata = { title: "Palvelut" };

function ServiceFields({ s, idPrefix }: { s?: AdminService; idPrefix: string }) {
  const id = (n: string) => `${idPrefix}-${n}`;
  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <input type="hidden" name="id" value={s?.id ?? ""} />
      <div className="sm:col-span-6">
        <label htmlFor={id("name")} className={labelClass}>
          Nimi
        </label>
        <input id={id("name")} name="name" required maxLength={120} defaultValue={s?.name} className={inputClass} />
      </div>
      <div className="sm:col-span-6">
        <label htmlFor={id("desc")} className={labelClass}>
          Kuvaus ajanvarauksessa
        </label>
        <textarea id={id("desc")} name="description" maxLength={1000} rows={2} defaultValue={s?.description} className={`${inputClass} py-2`} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={id("dur")} className={labelClass}>
          Kesto (min)
        </label>
        <input id={id("dur")} name="duration" type="number" min={15} max={480} step={5} required defaultValue={s?.duration ?? 60} className={inputClass} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={id("bb")} className={labelClass}>
          Tauko ennen (min)
        </label>
        <input id={id("bb")} name="bufferBefore" type="number" min={0} max={120} step={5} defaultValue={s?.bufferBefore ?? 0} className={inputClass} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={id("ba")} className={labelClass}>
          Tauko jälkeen (min)
        </label>
        <input id={id("ba")} name="bufferAfter" type="number" min={0} max={120} step={5} defaultValue={s?.bufferAfter ?? 0} className={inputClass} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={id("order")} className={labelClass}>
          Järjestys
        </label>
        <input id={id("order")} name="sortOrder" type="number" min={0} max={1000} defaultValue={s?.sortOrder ?? 100} className={inputClass} />
      </div>
      <label className="flex min-h-12 items-center gap-3 self-end sm:col-span-4">
        <input type="checkbox" name="active" defaultChecked={s?.active ?? true} className="h-5 w-5 accent-[var(--color-pine)]" />
        Varattavissa verkossa
      </label>
    </div>
  );
}

export default async function ServicesPage() {
  const services = await listAllServices(getDb()!);
  return (
    <>
      <PageHeader
        title="Palvelut"
        lead="Verkossa varattavat palvelut. Kesto ja tauot vaikuttavat vain uusiin varauksiin."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        {services.map((s) => (
          <Card key={s.id}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-sans text-lg font-semibold text-ink">{s.name}</h2>
              {s.active ? <Badge tone="green">Käytössä</Badge> : <Badge>Pois käytöstä</Badge>}
            </div>
            <ActionForm action={saveServiceAction} submitLabel="Tallenna">
              <ServiceFields s={s} idPrefix={s.id} />
            </ActionForm>
          </Card>
        ))}
        <Card title="Lisää uusi palvelu">
          <ActionForm action={saveServiceAction} submitLabel="Lisää palvelu" resetOnSuccess>
            <ServiceFields idPrefix="new" />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
