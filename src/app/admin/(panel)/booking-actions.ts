"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminAction } from "@/lib/admin/auth";
import { cancelBooking } from "@/lib/admin/booking-admin";
import { processOutbox, retryEmailNow } from "@/lib/booking/outbox";
import { isValidDateString, isValidTimeString } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { errorInfo, logEvent } from "@/lib/log";

/**
 * Admin booking/calendar mutations. Every action re-checks the admin session
 * and origin, validates input, and leaves an audit event.
 */

export type ActionResult = { ok: boolean; message: string };

const uuid = z.uuid();
const date = z.string().refine(isValidDateString, "Valitse päivä.");
const time = z.string().refine(isValidTimeString, "Anna aika muodossa hh:mm.");
const reason = z.string().trim().max(200).optional().default("");

function db() {
  const sql = getDb();
  if (!sql) throw new Error("Database not configured");
  return sql;
}

async function audit(type: string, adminId: string, detail: Record<string, unknown>, bookingId?: string) {
  await db()`
    insert into public.booking_events (booking_id, type, actor, detail)
    values (${bookingId ?? null}, ${type}, ${`admin:${adminId}`}, ${db().json(detail as never)})
  `;
}

const fail = (message: string): ActionResult => ({ ok: false, message });

async function run(name: string, fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (error) {
    if ((error as Error).message === "Unauthorized" || (error as Error).message === "Forbidden") {
      return fail("Istunto on vanhentunut. Kirjaudu uudelleen.");
    }
    logEvent("error", `admin.${name}_error`, errorInfo(error));
    return fail("Tallennus epäonnistui. Yritä uudelleen.");
  }
}

export async function cancelBookingAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("cancel", async () => {
    const admin = await requireAdminAction();
    const id = uuid.safeParse(form.get("id"));
    const why = reason.safeParse(form.get("reason") ?? "");
    if (!id.success || !why.success) return fail("Virheellinen pyyntö.");
    const notify = form.get("notify") === "on";
    const result = await cancelBooking(db(), id.data, why.data, admin.userId, notify);
    if (result === "already_cancelled") return fail("Varaus on jo peruttu.");
    if (result === "in_past") return fail("Mennyttä varausta ei voi perua.");
    if (result === "not_found") return fail("Varausta ei löytynyt.");
    logEvent("info", "booking.cancelled", { bookingId: id.data, notify });
    if (notify) await processOutbox(db(), { bookingId: id.data }).catch(() => undefined);
    revalidatePath("/admin", "layout");
    return { ok: true, message: notify ? "Varaus peruttu. Asiakkaalle lähetettiin ilmoitus." : "Varaus peruttu." };
  });
}

export async function retryEmailAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("retry_email", async () => {
    const admin = await requireAdminAction();
    const id = uuid.safeParse(form.get("id"));
    if (!id.success) return fail("Virheellinen pyyntö.");
    await retryEmailNow(db(), id.data);
    await audit("email.manual_retry", admin.userId, { outboxId: id.data });
    const result = await processOutbox(db(), { limit: 5 });
    revalidatePath("/admin", "layout");
    return result.sent > 0
      ? { ok: true, message: "Viesti lähetettiin." }
      : fail("Lähetys epäonnistui edelleen. Järjestelmä yrittää uudelleen automaattisesti.");
  });
}

const blockSchema = z
  .object({ date, wholeDay: z.boolean(), start: z.string().optional(), end: z.string().optional(), reason })
  .refine((v) => v.wholeDay || (isValidTimeString(v.start ?? "") && isValidTimeString(v.end ?? "") && v.end! > v.start!), {
    message: "Anna alkamis- ja päättymisaika (päättyminen alkamisen jälkeen).",
  });

export async function blockTimeAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("block", async () => {
    const admin = await requireAdminAction();
    const parsed = blockSchema.safeParse({
      date: form.get("date"),
      wholeDay: form.get("wholeDay") === "on",
      start: form.get("start") || undefined,
      end: form.get("end") || undefined,
      reason: form.get("reason") ?? "",
    });
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const v = parsed.data;
    const sql = db();
    const [row] = await sql<{ id: string }[]>`
      insert into public.availability_exceptions (date, kind, start_time, end_time, reason, created_by)
      values (${v.date}::date, 'closed', ${v.wholeDay ? null : v.start!}::time, ${v.wholeDay ? null : v.end!}::time,
              ${v.reason || null}, ${admin.userId}::uuid)
      returning id::text
    `;
    await audit("calendar.blocked", admin.userId, { exceptionId: row.id, date: v.date, wholeDay: v.wholeDay, start: v.start, end: v.end });
    const [{ overlapping }] = await sql<{ overlapping: number }[]>`
      select count(*)::int as overlapping from public.bookings
       where booking_date = ${v.date}::date and status in ('pending','confirmed')
         and (${v.wholeDay} or (start_time < ${v.end ?? "00:00"}::time and end_time > ${v.start ?? "00:00"}::time))
    `;
    revalidatePath("/admin", "layout");
    return {
      ok: true,
      message: overlapping
        ? `Aika estetty. Huom: ajalle on jo ${overlapping} varaus(ta), joita ei peruttu automaattisesti.`
        : v.wholeDay
          ? "Päivä estetty."
          : "Aika estetty.",
    };
  });
}

const openSchema = z
  .object({ date, start: time, end: time, reason })
  .refine((v) => v.end > v.start, { message: "Päättymisajan pitää olla alkamisajan jälkeen." });

export async function openTimeAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("open", async () => {
    const admin = await requireAdminAction();
    const parsed = openSchema.safeParse({
      date: form.get("date"),
      start: form.get("start"),
      end: form.get("end"),
      reason: form.get("reason") ?? "",
    });
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const v = parsed.data;
    const [row] = await db()<{ id: string }[]>`
      insert into public.availability_exceptions (date, kind, start_time, end_time, reason, created_by)
      values (${v.date}::date, 'open', ${v.start}::time, ${v.end}::time, ${v.reason || null}, ${admin.userId}::uuid)
      returning id::text
    `;
    await audit("calendar.exception_opened", admin.userId, { exceptionId: row.id, date: v.date, start: v.start, end: v.end });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Poikkeusaukiolo lisätty. Sinä päivänä käytetään vain poikkeusaukioloja." };
  });
}

export async function deleteExceptionAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("delete_exception", async () => {
    const admin = await requireAdminAction();
    const id = uuid.safeParse(form.get("id"));
    if (!id.success) return fail("Virheellinen pyyntö.");
    const rows = await db()`delete from public.availability_exceptions where id = ${id.data}::uuid returning date::text`;
    if (!rows.length) return fail("Poikkeusta ei löytynyt.");
    await audit("calendar.exception_removed", admin.userId, { exceptionId: id.data, date: rows[0].date });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Poistettu." };
  });
}

const ruleSchema = z
  .object({ weekday: z.coerce.number().int().min(1).max(7), start: time, end: time })
  .refine((v) => v.end > v.start, { message: "Päättymisajan pitää olla alkamisajan jälkeen." });

export async function addRuleAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("add_rule", async () => {
    const admin = await requireAdminAction();
    const parsed = ruleSchema.safeParse({ weekday: form.get("weekday"), start: form.get("start"), end: form.get("end") });
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const v = parsed.data;
    const sql = db();
    const [{ overlaps }] = await sql<{ overlaps: number }[]>`
      select count(*)::int as overlaps from public.availability_rules
       where active and service_id is null and weekday = ${v.weekday}
         and start_time < ${v.end}::time and end_time > ${v.start}::time
    `;
    if (overlaps) return fail("Aika menee päällekkäin olemassa olevan aukioloajan kanssa.");
    await sql`
      insert into public.availability_rules (weekday, start_time, end_time)
      values (${v.weekday}, ${v.start}::time, ${v.end}::time)
    `;
    await audit("calendar.rule_added", admin.userId, v);
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Aukioloaika lisätty." };
  });
}

export async function deleteRuleAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("delete_rule", async () => {
    const admin = await requireAdminAction();
    const id = uuid.safeParse(form.get("id"));
    if (!id.success) return fail("Virheellinen pyyntö.");
    await db()`delete from public.availability_rules where id = ${id.data}::uuid`;
    await audit("calendar.rule_removed", admin.userId, { ruleId: id.data });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Aukioloaika poistettu. Olemassa olevat varaukset säilyvät." };
  });
}

const serviceSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  name: z.string().trim().min(1, "Anna palvelulle nimi.").max(120),
  description: z.string().trim().max(1000),
  duration: z.coerce.number().int().min(15, "Kesto vähintään 15 min.").max(480, "Kesto enintään 8 h."),
  bufferBefore: z.coerce.number().int().min(0).max(120),
  bufferAfter: z.coerce.number().int().min(0).max(120),
  sortOrder: z.coerce.number().int().min(0).max(1000),
  active: z.boolean(),
});

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export async function saveServiceAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("save_service", async () => {
    const admin = await requireAdminAction();
    const parsed = serviceSchema.safeParse({
      id: form.get("id") ?? "",
      name: form.get("name"),
      description: form.get("description") ?? "",
      duration: form.get("duration"),
      bufferBefore: form.get("bufferBefore") || 0,
      bufferAfter: form.get("bufferAfter") || 0,
      sortOrder: form.get("sortOrder") || 0,
      active: form.get("active") === "on",
    });
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const v = parsed.data;
    const sql = db();
    if (v.id) {
      // Changing a duration affects future bookings only; existing ones keep their times.
      await sql`
        update public.services
           set name = ${v.name}, description = ${v.description}, duration = ${v.duration},
               buffer_before = ${v.bufferBefore}, buffer_after = ${v.bufferAfter},
               sort_order = ${v.sortOrder}, active = ${v.active}
         where id = ${v.id}::uuid
      `;
      await audit("service.updated", admin.userId, { serviceId: v.id, duration: v.duration, active: v.active });
    } else {
      const base = slugify(v.name) || "palvelu";
      const [{ taken }] = await sql<{ taken: number }[]>`select count(*)::int as taken from public.services where slug like ${base + "%"}`;
      const slug = taken ? `${base}-${taken + 1}` : base;
      await sql`
        insert into public.services (slug, name, description, duration, buffer_before, buffer_after, sort_order, active)
        values (${slug}, ${v.name}, ${v.description}, ${v.duration}, ${v.bufferBefore}, ${v.bufferAfter}, ${v.sortOrder}, ${v.active})
      `;
      await audit("service.created", admin.userId, { slug });
    }
    revalidatePath("/admin", "layout");
    revalidatePath("/ajanvaraus");
    return { ok: true, message: v.id ? "Palvelu tallennettu." : "Palvelu lisätty." };
  });
}

const settingsSchema = z.object({
  minNoticeHours: z.coerce.number().min(0).max(720),
  maxDaysAhead: z.coerce.number().int().min(1).max(365),
  slotStepMinutes: z.coerce.number().int().refine((v) => [5, 10, 15, 20, 30, 60].includes(v), "Valitse aikaväli listasta."),
});

export async function saveBookingSettingsAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run("booking_settings", async () => {
    const admin = await requireAdminAction();
    const parsed = settingsSchema.safeParse({
      minNoticeHours: form.get("minNoticeHours"),
      maxDaysAhead: form.get("maxDaysAhead"),
      slotStepMinutes: form.get("slotStepMinutes"),
    });
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const v = parsed.data;
    await db()`
      update public.booking_settings
         set min_notice_minutes = ${Math.round(v.minNoticeHours * 60)}, max_days_ahead = ${v.maxDaysAhead},
             slot_step_minutes = ${v.slotStepMinutes}
       where id = 1
    `;
    await audit("settings.booking_updated", admin.userId, v);
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Asetukset tallennettu." };
  });
}
