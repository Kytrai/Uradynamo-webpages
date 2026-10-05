import "server-only";
import type postgres from "postgres";

/**
 * All booking SQL. Availability and slot validity are computed by the
 * database (available_slots / slot_problem), never in TypeScript.
 * Dates and times cross this boundary as local wall-clock strings
 * ("2026-10-12", "09:00") in the canonical zone Europe/Helsinki.
 */

export type BookableService = {
  id: string;
  slug: string;
  name: string;
  description: string;
  duration: number;
};

export type BookingRecord = {
  id: string;
  serviceId: string;
  serviceName: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "pending" | "confirmed" | "cancelled" | "failed";
  idempotencyKey: string;
  requestHash: string | null;
};

export type DayAvailability = { date: string; slots: string[] };

type Sql = postgres.Sql | postgres.TransactionSql;

export async function listActiveServices(sql: Sql): Promise<BookableService[]> {
  return sql<BookableService[]>`
    select id, slug, name, description, duration
      from public.services
     where active
     order by sort_order, name
  `;
}

export async function getActiveServiceBySlug(sql: Sql, slug: string): Promise<BookableService | null> {
  const rows = await sql<BookableService[]>`
    select id, slug, name, description, duration
      from public.services
     where slug = ${slug} and active
  `;
  return rows[0] ?? null;
}

/** Bookable start times between two local dates, from canonical data. */
export async function getAvailability(
  sql: Sql,
  serviceId: string,
  from: string,
  to: string,
): Promise<DayAvailability[]> {
  const rows = await sql<{ date: string; time: string }[]>`
    select slot_date::text as date, to_char(start_time, 'HH24:MI') as time
      from public.available_slots(${serviceId}::uuid, ${from}::date, ${to}::date)
  `;
  const days = new Map<string, string[]>();
  for (const r of rows) {
    const list = days.get(r.date) ?? [];
    list.push(r.time);
    days.set(r.date, list);
  }
  return [...days].map(([date, slots]) => ({ date, slots }));
}

/** Today's date and the last bookable date, in the canonical zone. */
export async function getBookingWindow(sql: Sql): Promise<{ today: string; lastDate: string }> {
  const [row] = await sql<{ today: string; lastDate: string }[]>`
    select (now() at time zone 'Europe/Helsinki')::date::text as today,
           ((now() at time zone 'Europe/Helsinki')::date + max_days_ahead)::text as "lastDate"
      from public.booking_settings where id = 1
  `;
  return row;
}

const bookingColumns = (sql: Sql) => sql`
  b.id,
  b.service_id as "serviceId",
  s.name as "serviceName",
  b.booking_date::text as date,
  to_char(b.start_time, 'HH24:MI') as "startTime",
  to_char(b.end_time, 'HH24:MI') as "endTime",
  b.status,
  b.idempotency_key::text as "idempotencyKey",
  b.request_hash as "requestHash"
`;

export async function findBookingByIdempotencyKey(sql: Sql, key: string): Promise<BookingRecord | null> {
  const rows = await sql<BookingRecord[]>`
    select ${bookingColumns(sql)}
      from public.bookings b join public.services s on s.id = b.service_id
     where b.idempotency_key = ${key}::uuid
  `;
  return rows[0] ?? null;
}

export async function insertWebBooking(
  sql: Sql,
  b: {
    serviceId: string;
    name: string;
    email: string;
    phone?: string;
    date: string;
    startTime: string;
    notes?: string;
    idempotencyKey: string;
    requestHash: string;
  },
): Promise<BookingRecord> {
  // end_time, buffers and slot validity are set/enforced by the DB trigger.
  const [row] = await sql<{ id: string }[]>`
    insert into public.bookings
      (service_id, customer_name, customer_email, customer_phone, booking_date,
       start_time, end_time, notes, status, source, idempotency_key, request_hash)
    values
      (${b.serviceId}::uuid, ${b.name}, ${b.email}, ${b.phone ?? null}, ${b.date}::date,
       ${b.startTime}::time, ${b.startTime}::time, ${b.notes ?? null}, 'confirmed', 'web',
       ${b.idempotencyKey}::uuid, ${b.requestHash})
    returning id
  `;
  const rows = await sql<BookingRecord[]>`
    select ${bookingColumns(sql)}
      from public.bookings b join public.services s on s.id = b.service_id
     where b.id = ${row.id}
  `;
  return rows[0];
}

export async function recordBookingEvent(
  sql: Sql,
  e: { bookingId?: string | null; type: string; actor?: string; detail?: Record<string, unknown> },
): Promise<void> {
  await sql`
    insert into public.booking_events (booking_id, type, actor, detail)
    values (${e.bookingId ?? null}, ${e.type}, ${e.actor ?? "system"}, ${sql.json((e.detail ?? {}) as never)})
  `;
}

export async function enqueueEmails(
  sql: Sql,
  bookingId: string,
  kinds: ("booking_confirmation" | "booking_notification" | "booking_cancellation")[],
): Promise<void> {
  for (const kind of kinds) {
    await sql`
      insert into public.email_outbox (booking_id, kind)
      values (${bookingId}, ${kind})
      on conflict (booking_id, kind) do nothing
    `;
  }
}
