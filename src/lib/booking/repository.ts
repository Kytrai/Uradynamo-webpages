import "server-only";
import type postgres from "postgres";
import type { AvailabilityException, AvailabilityRule, BusyPeriod } from "./slots";

/**
 * All SQL for booking lives here. Dates and times are cast to text so they stay
 * plain local wall-clock strings ("2026-10-12", "09:00") end to end.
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
  date: string;
  startTime: string;
  endTime: string;
  status: string;
};

export class SlotTakenError extends Error {
  constructor() {
    super("The requested time slot is no longer available.");
    this.name = "SlotTakenError";
  }
}

export async function listActiveServices(sql: postgres.Sql): Promise<BookableService[]> {
  return sql<BookableService[]>`
    select id, slug, name, description, duration
    from public.services
    where active
    order by sort_order, name
  `;
}

export async function getActiveServiceBySlug(
  sql: postgres.Sql,
  slug: string,
): Promise<BookableService | null> {
  const rows = await sql<BookableService[]>`
    select id, slug, name, description, duration
    from public.services
    where slug = ${slug} and active
  `;
  return rows[0] ?? null;
}

export async function loadAvailabilityData(
  sql: postgres.Sql,
  fromDate: string,
  toDate: string,
): Promise<{
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  busy: BusyPeriod[];
}> {
  const [rules, exceptions, busy] = await Promise.all([
    sql<AvailabilityRule[]>`
      select weekday,
             to_char(start_time, 'HH24:MI') as "startTime",
             to_char(end_time, 'HH24:MI') as "endTime",
             service_id as "serviceId"
      from public.availability_rules
      where active
    `,
    sql<AvailabilityException[]>`
      select date::text as date,
             to_char(start_time, 'HH24:MI') as "startTime",
             to_char(end_time, 'HH24:MI') as "endTime"
      from public.availability_exceptions
      where date between ${fromDate}::date and ${toDate}::date
    `,
    sql<BusyPeriod[]>`
      select booking_date::text as date,
             to_char(start_time, 'HH24:MI') as "startTime",
             to_char(end_time, 'HH24:MI') as "endTime"
      from public.bookings
      where booking_date between ${fromDate}::date and ${toDate}::date
        and status in ('pending', 'confirmed')
    `,
  ]);
  return { rules: [...rules], exceptions: [...exceptions], busy: [...busy] };
}

export async function insertBooking(
  sql: postgres.Sql,
  booking: {
    serviceId: string;
    name: string;
    email: string;
    phone?: string;
    date: string;
    startTime: string;
    endTime: string;
    notes?: string;
    status: "pending" | "confirmed";
  },
): Promise<BookingRecord> {
  try {
    const rows = await sql<BookingRecord[]>`
      insert into public.bookings
        (service_id, customer_name, customer_email, customer_phone,
         booking_date, start_time, end_time, notes, status)
      values
        (${booking.serviceId}, ${booking.name}, ${booking.email}, ${booking.phone ?? null},
         ${booking.date}::date, ${booking.startTime}::time, ${booking.endTime}::time,
         ${booking.notes ?? null}, ${booking.status})
      returning id,
                service_id as "serviceId",
                booking_date::text as date,
                to_char(start_time, 'HH24:MI') as "startTime",
                to_char(end_time, 'HH24:MI') as "endTime",
                status
    `;
    return rows[0];
  } catch (error) {
    // 23P01 = exclusion_violation: an overlapping active booking exists.
    if ((error as { code?: string }).code === "23P01") throw new SlotTakenError();
    throw error;
  }
}
