import "server-only";
import type postgres from "postgres";

/** Queries for the admin booking views. Times are local (Europe/Helsinki). */

export type AdminBooking = {
  id: string;
  serviceName: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "pending" | "confirmed" | "cancelled" | "failed";
  source: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  notes: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  startsAt: string;
};

const cols = (sql: postgres.Sql) => sql`
  b.id::text, s.name as "serviceName", b.booking_date::text as date,
  to_char(b.start_time, 'HH24:MI') as "startTime", to_char(b.end_time, 'HH24:MI') as "endTime",
  b.status, b.source, b.customer_name as "customerName", b.customer_email as "customerEmail",
  b.customer_phone as "customerPhone", b.notes,
  to_char(b.created_at at time zone 'Europe/Helsinki', 'YYYY-MM-DD"T"HH24:MI') as "createdAt",
  to_char(b.cancelled_at at time zone 'Europe/Helsinki', 'YYYY-MM-DD"T"HH24:MI') as "cancelledAt",
  b.cancel_reason as "cancelReason", b.starts_at as "startsAt"
`;

export type BookingFilter = "upcoming" | "past" | "cancelled" | "all";

export async function listBookings(sql: postgres.Sql, filter: BookingFilter, limit = 200): Promise<AdminBooking[]> {
  const where =
    filter === "upcoming"
      ? sql`b.status in ('pending','confirmed') and b.ends_at >= now()`
      : filter === "past"
        ? sql`b.status in ('pending','confirmed') and b.ends_at < now()`
        : filter === "cancelled"
          ? sql`b.status = 'cancelled'`
          : sql`true`;
  const order = filter === "upcoming" ? sql`b.starts_at asc` : sql`b.starts_at desc`;
  return sql<AdminBooking[]>`
    select ${cols(sql)} from public.bookings b join public.services s on s.id = b.service_id
     where ${where} order by ${order} limit ${limit}
  `;
}

export async function getBooking(sql: postgres.Sql, id: string): Promise<AdminBooking | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const rows = await sql<AdminBooking[]>`
    select ${cols(sql)} from public.bookings b join public.services s on s.id = b.service_id where b.id = ${id}::uuid
  `;
  return rows[0] ?? null;
}

export type OutboxRow = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  nextAttemptAt: string;
};

export async function bookingEmails(sql: postgres.Sql, bookingId: string): Promise<OutboxRow[]> {
  return sql<OutboxRow[]>`
    select id::text, kind, status, attempts, last_error as "lastError",
           to_char(sent_at at time zone 'Europe/Helsinki', 'YYYY-MM-DD"T"HH24:MI') as "sentAt",
           to_char(next_attempt_at at time zone 'Europe/Helsinki', 'YYYY-MM-DD"T"HH24:MI') as "nextAttemptAt"
      from public.email_outbox where booking_id = ${bookingId}::uuid order by created_at
  `;
}

export type EventRow = { id: number; type: string; actor: string; createdAt: string; detail: Record<string, unknown> };

export async function bookingEventsFor(sql: postgres.Sql, bookingId: string): Promise<EventRow[]> {
  return sql<EventRow[]>`
    select id::int, type, actor, detail,
           to_char(created_at at time zone 'Europe/Helsinki', 'YYYY-MM-DD"T"HH24:MI:SS') as "createdAt"
      from public.booking_events where booking_id = ${bookingId}::uuid order by id
  `;
}

export async function cancelBooking(
  sql: postgres.Sql,
  id: string,
  reason: string,
  adminId: string,
  notifyCustomer: boolean,
): Promise<"ok" | "not_found" | "already_cancelled" | "in_past"> {
  return sql.begin(async (tx) => {
    const rows = await tx<{ status: string; startsAt: Date }[]>`
      select status, starts_at as "startsAt" from public.bookings where id = ${id}::uuid for update
    `;
    const b = rows[0];
    if (!b) return "not_found";
    if (b.status === "cancelled") return "already_cancelled";
    if (b.startsAt.getTime() <= Date.now()) return "in_past";
    await tx`
      update public.bookings
         set status = 'cancelled', cancelled_by = ${adminId}::uuid, cancel_reason = ${reason || null}
       where id = ${id}::uuid
    `;
    if (notifyCustomer) {
      await tx`
        insert into public.email_outbox (booking_id, kind) values (${id}::uuid, 'booking_cancellation')
        on conflict (booking_id, kind) do nothing
      `;
    }
    await tx`
      insert into public.booking_events (booking_id, type, actor, detail)
      values (${id}::uuid, 'booking.cancelled', ${`admin:${adminId}`}, ${tx.json({ notifyCustomer })})
    `;
    return "ok";
  });
}

export type CalendarDay = {
  date: string;
  weekday: number;
  windows: { start: string; end: string }[];
  closed: { id: string; start: string | null; end: string | null; reason: string | null }[];
  opened: { id: string; start: string; end: string; reason: string | null }[];
  bookings: { id: string; start: string; end: string; serviceName: string; customerName: string; status: string }[];
};

/** Everything the calendar needs for a range of local dates. */
export async function calendarRange(sql: postgres.Sql, from: string, days: number): Promise<CalendarDay[]> {
  const rows = await sql<{ date: string; weekday: number }[]>`
    select d::date::text as date, extract(isodow from d)::int as weekday
      from generate_series(${from}::date, ${from}::date + ${days - 1}::int, interval '1 day') d
  `;
  const [windows, exceptions, bookings] = await Promise.all([
    sql<{ date: string; start: string; end: string }[]>`
      select d::date::text as date, to_char(w.start_time, 'HH24:MI') as start, to_char(w.end_time, 'HH24:MI') as end
        from generate_series(${from}::date, ${from}::date + ${days - 1}::int, interval '1 day') d
        cross join lateral public.opening_windows(d::date, null) w
       order by 1, 2
    `,
    sql<{ id: string; date: string; kind: string; start: string | null; end: string | null; reason: string | null }[]>`
      select id::text, date::text, kind, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end, reason
        from public.availability_exceptions
       where date between ${from}::date and ${from}::date + ${days - 1}::int
       order by date, start_time nulls first
    `,
    sql<{ id: string; date: string; start: string; end: string; serviceName: string; customerName: string; status: string }[]>`
      select b.id::text, b.booking_date::text as date, to_char(b.start_time, 'HH24:MI') as start,
             to_char(b.end_time, 'HH24:MI') as end, s.name as "serviceName", b.customer_name as "customerName", b.status
        from public.bookings b join public.services s on s.id = b.service_id
       where b.booking_date between ${from}::date and ${from}::date + ${days - 1}::int
         and b.status in ('pending','confirmed')
       order by b.booking_date, b.start_time
    `,
  ]);
  return rows.map((r) => ({
    ...r,
    windows: windows.filter((w) => w.date === r.date).map(({ start, end }) => ({ start, end })),
    closed: exceptions
      .filter((e) => e.date === r.date && e.kind === "closed")
      .map(({ id, start, end, reason }) => ({ id, start, end, reason })),
    opened: exceptions
      .filter((e) => e.date === r.date && e.kind === "open")
      .map(({ id, start, end, reason }) => ({ id, start: start!, end: end!, reason })),
    bookings: bookings
      .filter((b) => b.date === r.date)
      .map((b) => ({ id: b.id, start: b.start, end: b.end, serviceName: b.serviceName, customerName: b.customerName, status: b.status })),
  }));
}

export type Rule = { id: string; weekday: number; start: string; end: string; serviceId: string | null; serviceName: string | null };

export async function listRules(sql: postgres.Sql): Promise<Rule[]> {
  return sql<Rule[]>`
    select r.id::text, r.weekday, to_char(r.start_time, 'HH24:MI') as start, to_char(r.end_time, 'HH24:MI') as end,
           r.service_id::text as "serviceId", s.name as "serviceName"
      from public.availability_rules r left join public.services s on s.id = r.service_id
     where r.active order by r.weekday, r.start_time
  `;
}

export type ExceptionRow = { id: string; date: string; kind: "closed" | "open"; start: string | null; end: string | null; reason: string | null };

export async function listUpcomingExceptions(sql: postgres.Sql): Promise<ExceptionRow[]> {
  return sql<ExceptionRow[]>`
    select id::text, date::text, kind, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end, reason
      from public.availability_exceptions
     where date >= (now() at time zone 'Europe/Helsinki')::date
     order by date, start_time nulls first
  `;
}

export type AdminService = {
  id: string;
  slug: string;
  name: string;
  description: string;
  duration: number;
  bufferBefore: number;
  bufferAfter: number;
  sortOrder: number;
  active: boolean;
};

export async function listAllServices(sql: postgres.Sql): Promise<AdminService[]> {
  return sql<AdminService[]>`
    select id::text, slug, name, description, duration, buffer_before as "bufferBefore",
           buffer_after as "bufferAfter", sort_order as "sortOrder", active
      from public.services order by sort_order, name
  `;
}

export type BookingSettingsRow = { slotStepMinutes: number; minNoticeMinutes: number; maxDaysAhead: number };

export async function getBookingSettings(sql: postgres.Sql): Promise<BookingSettingsRow> {
  const [row] = await sql<BookingSettingsRow[]>`
    select slot_step_minutes as "slotStepMinutes", min_notice_minutes as "minNoticeMinutes", max_days_ahead as "maxDaysAhead"
      from public.booking_settings where id = 1
  `;
  return row;
}

export type DashboardStats = {
  today: string;
  todayBookings: number;
  weekBookings: number;
  failedEmails: number;
  pendingEmails: number;
  rejectedLast7: number;
  createdLast7: number;
};

export async function dashboardStats(sql: postgres.Sql): Promise<DashboardStats> {
  const [row] = await sql<DashboardStats[]>`
    with today as (select (now() at time zone 'Europe/Helsinki')::date as d)
    select (select d::text from today) as today,
      (select count(*)::int from public.bookings, today where booking_date = today.d and status in ('pending','confirmed')) as "todayBookings",
      (select count(*)::int from public.bookings, today where booking_date between today.d and today.d + 6 and status in ('pending','confirmed')) as "weekBookings",
      (select count(*)::int from public.email_outbox where status = 'failed') as "failedEmails",
      (select count(*)::int from public.email_outbox where status in ('pending','sending') and attempts > 0) as "pendingEmails",
      (select count(*)::int from public.booking_events where type like 'booking.rejected.%' and created_at > now() - interval '7 days') as "rejectedLast7",
      (select count(*)::int from public.booking_events where type = 'booking.created' and created_at > now() - interval '7 days') as "createdLast7"
  `;
  return row;
}

export type FailedEmail = { id: string; bookingId: string; kind: string; attempts: number; lastError: string | null; customerName: string; date: string; startTime: string };

export async function failedEmails(sql: postgres.Sql): Promise<FailedEmail[]> {
  return sql<FailedEmail[]>`
    select o.id::text, o.booking_id::text as "bookingId", o.kind, o.attempts, o.last_error as "lastError",
           b.customer_name as "customerName", b.booking_date::text as date, to_char(b.start_time, 'HH24:MI') as "startTime"
      from public.email_outbox o join public.bookings b on b.id = o.booking_id
     where o.status = 'failed' order by o.updated_at desc limit 20
  `;
}
