"use client";

import { useState } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { inputClass, labelClass } from "@/components/admin/ui";
import { blockTimeAction } from "../booking-actions";

export function BlockForm({ defaultDate }: { defaultDate: string }) {
  const [wholeDay, setWholeDay] = useState(false);
  return (
    <ActionForm action={blockTimeAction} submitLabel={wholeDay ? "Estä koko päivä" : "Estä aika"} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="block-date" className={labelClass}>
            Päivä
          </label>
          <input id="block-date" name="date" type="date" required defaultValue={defaultDate} className={inputClass} />
        </div>
        <label className="flex min-h-12 items-center gap-3 self-end">
          <input
            type="checkbox"
            name="wholeDay"
            checked={wholeDay}
            onChange={(e) => setWholeDay(e.target.checked)}
            className="h-5 w-5 accent-[var(--color-pine)]"
          />
          Koko päivä
        </label>
        {!wholeDay && (
          <>
            <div>
              <label htmlFor="block-start" className={labelClass}>
                Alkaa
              </label>
              <input id="block-start" name="start" type="time" step={300} required className={inputClass} />
            </div>
            <div>
              <label htmlFor="block-end" className={labelClass}>
                Päättyy
              </label>
              <input id="block-end" name="end" type="time" step={300} required className={inputClass} />
            </div>
          </>
        )}
        <div className="sm:col-span-2">
          <label htmlFor="block-reason" className={labelClass}>
            Syy (vain sinulle, valinnainen)
          </label>
          <input id="block-reason" name="reason" maxLength={200} className={inputClass} placeholder="Esim. koulutuspäivä" />
        </div>
      </div>
    </ActionForm>
  );
}
