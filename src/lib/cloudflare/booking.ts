import { bookingSchema, idempotencyKeySchema, type BookingInput } from '@/lib/validation';
import { bookingConfirmationEmail, bookingNotificationEmail } from '@/lib/email/templates';
import { loadEmailContent } from './content';
import { ApiError, first, OWNER_RECIPIENT, query, sha256, type CloudflareEnv } from './types';
import { addLocalDays, localInstant, localParts, TIMEZONE, weekday } from './time';
import { getPageDefinition, serviceKeys } from '@/lib/cms/pages';
import { bookingStatesOf, isBookable, unreleasedBookingSlugs } from '@/lib/services/status';
import { meetingInstructions, type MeetingMethodOption } from '@/lib/booking/meeting';
import { holidayOnDate, type HolidayRow } from '@/lib/booking/holidays';
import { methodsByService, meetingMethodOption, resolveMeetingMethod } from './meeting-methods';

export type Service = {
  id: string; slug: string; name: string; description: string; duration_minutes: number;
  buffer_before: number; buffer_after: number; active: number;
};
export type Settings = { slot_step_minutes: number; min_notice_minutes: number; max_days_ahead: number; revision: number };
type Window = { start_time: string; end_time: string };
type Exception = { kind: 'open' | 'closed'; start_time: string | null; end_time: string | null };
export type OneOffBlock = { starts_at: number; ends_at: number };
export type RecurringBlock = {
  id: string; weekdays: string; start_time: string; end_time: string;
  valid_from: string; valid_until: string | null; status: string;
};
export type BlockException = { series_id: string; exception_date: string };
export type Booking = {
  id: string; service: string; date: string; startTime: string; endTime: string; status: string; request_hash: string;
  meetingMethodId: string | null; meetingMethod: string | null;
};
const publicColumns = `b.id, s.name AS service, b.booking_date AS date, b.start_time AS startTime,
 b.end_time AS endTime, b.status, b.request_hash, b.meeting_method_id AS meetingMethodId, m.name AS meetingMethod`;
export const lookupBooking = (db: D1Database, key: string) => first<Booking>(db,
  `SELECT ${publicColumns} FROM bookings b JOIN services s ON s.id = b.service_id
   LEFT JOIN meeting_methods m ON m.id = b.meeting_method_id WHERE idempotency_key = ?`, key);
export function publicBooking(b: Booking) {
  return { id: b.id, service: b.service, date: b.date, startTime: b.startTime, endTime: b.endTime, status: b.status,
    meetingMethod: b.meetingMethod };
}
export const services = (db: D1Database) => query<Service>(db, 'SELECT * FROM services WHERE active = 1 ORDER BY sort_order, name');

/** Booking services held back by a published "coming"/"hidden" service on the site. */
// One light query on every booking request: only status + booking link are
// read (no full content validation), unpublished pages use their defaults.
export async function unreleasedServices(db: D1Database): Promise<Set<string>> {
  const rows = await query<{ key: string; published_value: string | null }>(db,
    `SELECT key, published_value FROM content_entries WHERE key IN (${serviceKeys.map(() => '?').join(',')})`, ...serviceKeys);
  const published = new Map(rows.map(r => [r.key, r.published_value]));
  return unreleasedBookingSlugs(serviceKeys.flatMap(key => {
    const stored = published.get(key);
    return bookingStatesOf(stored ? JSON.parse(stored) : getPageDefinition(key)!.defaults);
  }));
}

/** Services that can be booked right now (public list, availability). */
export async function bookableServices(db: D1Database): Promise<Service[]> {
  const [rows, unreleased] = await Promise.all([services(db), unreleasedServices(db)]);
  return rows.filter(s => isBookable(s, unreleased));
}

/** Public booking services with the meeting methods the customer may choose. */
export async function bookableServiceOptions(db: D1Database): Promise<(Service & { methods: MeetingMethodOption[] })[]> {
  const list = await bookableServices(db);
  const methods = await methodsByService(db, list.map(s => s.id));
  return list.map(s => ({ ...s, methods: (methods.get(s.id) ?? []).map(meetingMethodOption) }));
}

/**
 * The server-side gate for every booking path (single, group, series; public
 * and admin): a service that is not bookable is reported as unknown, exactly
 * like a service that does not exist, whatever the client sends.
 */
export async function requireBookableService(db: D1Database, slug: string): Promise<Service> {
  const [service, unreleased] = await Promise.all([
    first<Service>(db, 'SELECT * FROM services WHERE slug = ? AND active = 1', slug),
    unreleasedServices(db),
  ]);
  if (!service || !isBookable(service, unreleased)) throw new ApiError('unknown_service', 404);
  return service;
}

export function blockApplies(block: RecurringBlock, date: string, skipped: Set<string>): boolean {
  if (block.status !== 'active') return false;
  if (date < block.valid_from || (block.valid_until && date > block.valid_until)) return false;
  if (skipped.has(`${block.id}:${date}`)) return false;
  let days: number[];
  try { days = JSON.parse(block.weekdays) as number[]; } catch { return false; }
  return days.includes(weekday(date));
}

/** Wall-clock overlap of a booking slot (with service buffers) and a block window. */
export function slotBlockedByRecurring(
  slotStartMin: number, slotEndMin: number, bufferBefore: number, bufferAfter: number,
  block: RecurringBlock,
): boolean {
  const toMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
  return slotStartMin - bufferBefore < toMin(block.end_time) && slotEndMin + bufferAfter > toMin(block.start_time);
}

async function calendar(db: D1Database, serviceId: string, date: string) {
  // One transactional snapshot: settings revision and all availability inputs match.
  // Blocks are part of the snapshot: unavailability is calculated, never stored
  // by deleting slots.
  const results = await db.batch([
    db.prepare('SELECT * FROM booking_settings WHERE id = 1'),
    db.prepare('SELECT * FROM services WHERE id = ? AND active = 1').bind(serviceId),
    db.prepare('SELECT start_time,end_time FROM availability_rules WHERE enabled = 1 AND weekday = ? AND (service_id IS NULL OR service_id = ?)').bind(weekday(date), serviceId),
    db.prepare('SELECT kind,start_time,end_time FROM availability_exceptions WHERE date = ?').bind(date),
    db.prepare('SELECT occupied_start,occupied_end FROM bookings WHERE status = ? AND booking_date = ?').bind('confirmed', date),
    db.prepare('SELECT starts_at,ends_at FROM availability_blocks WHERE date = ?').bind(date),
    db.prepare(`SELECT id,weekdays,start_time,end_time,valid_from,valid_until,status FROM availability_block_series
      WHERE status = 'active' AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?)`).bind(date, date),
    db.prepare('SELECT series_id,exception_date FROM availability_block_exceptions WHERE exception_date = ?').bind(date),
    db.prepare('SELECT id,holiday_key,name,rule,month,day,offset_days,date,recurring,enabled,builtin FROM holiday_exclusions WHERE enabled = 1'),
  ]);
  return {
    settings: results[0].results[0] as unknown as Settings,
    service: results[1].results[0] as unknown as Service | undefined,
    rules: results[2].results as unknown as Window[],
    exceptions: results[3].results as unknown as Exception[],
    occupied: results[4].results as unknown as { occupied_start: number; occupied_end: number }[],
    blocks: results[5].results as unknown as OneOffBlock[],
    recurringBlocks: results[6].results as unknown as RecurringBlock[],
    blockExceptions: results[7].results as unknown as BlockException[],
    holidays: results[8].results as unknown as HolidayRow[],
  };
}

export async function availableTimes(db: D1Database, serviceId: string, date: string, now = Date.now(), snapshot?: Awaited<ReturnType<typeof calendar>>) {
  const data = snapshot ?? await calendar(db, serviceId, date);
  const { settings, service, exceptions, occupied } = data;
  const blocks = data.blocks ?? [];
  const recurringBlocks = data.recurringBlocks ?? [];
  const skipped = new Set((data.blockExceptions ?? []).map(e => `${e.series_id}:${e.exception_date}`));
  if (!service || !settings) throw new ApiError('unknown_service', 404);
  const today = localParts(now).date;
  const noTimes: string[] = [];
  if (date < today || date > addLocalDays(today, settings.max_days_ahead)) return { times: noTimes, ...data, holiday: null };
  // Holiday exclusions are configuration, not stored slots: the date simply
  // yields no bookable times. Existing bookings on that date stay untouched.
  const holiday = holidayOnDate(data.holidays ?? [], date);
  if (holiday) return { times: noTimes, ...data, holiday: holiday.name };
  if (exceptions.some(e => e.kind === 'closed' && !e.start_time)) return { times: noTimes, ...data, holiday: null };
  const openings = exceptions.filter(e => e.kind === 'open') as Window[];
  const windows = openings.length ? openings : data.rules;
  const times = new Set<string>();
  const minute = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
  const label = (v: number) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
  for (const window of windows) {
    // The window boundaries are invariant across its candidate slots. Temporal
    // timezone conversion is expensive on Workers; resolve these only once.
    let windowStart: number, windowEnd: number;
    try {
      windowStart = localInstant(date, window.start_time);
      windowEnd = localInstant(date, window.end_time);
    } catch { continue; }
    for (let m = minute(window.start_time); m < minute(window.end_time); m += settings.slot_step_minutes) {
      let starts: number;
      try {
        starts = localInstant(date, label(m));
      } catch { continue; }
      const occupiedStart = starts - service.buffer_before * 60_000;
      const occupiedEnd = starts + (service.duration_minutes + service.buffer_after) * 60_000;
      if (starts < now + settings.min_notice_minutes * 60_000 || occupiedStart < windowStart || occupiedEnd > windowEnd) continue;
      if (occupied.some(b => b.occupied_start < occupiedEnd && b.occupied_end > occupiedStart)) continue;
      // One-off and recurring availability blocks occupy the calendar exactly
      // like bookings. Slots are filtered here; nothing is ever deleted.
      if (blocks.some(b => b.starts_at < occupiedEnd && b.ends_at > occupiedStart)) continue;
      if (recurringBlocks.some(b => blockApplies(b, date, skipped) &&
        slotBlockedByRecurring(m, m + service.duration_minutes, service.buffer_before, service.buffer_after, b))) continue;
      const closed = exceptions.some(e => {
        if (e.kind !== 'closed' || !e.start_time || !e.end_time) return false;
        try { return localInstant(date, e.start_time) < occupiedEnd && localInstant(date, e.end_time) > occupiedStart; }
        catch { return true; } // fail closed for invalid/ambiguous exceptions
      });
      if (!closed) times.add(label(m));
    }
  }
  return { times: [...times].sort(), ...data, holiday: null };
}

export async function availabilityRange(db: D1Database, serviceId: string, from: string, to: string, now = Date.now()) {
  const result = await db.batch([
    db.prepare('SELECT * FROM booking_settings WHERE id = 1'),
    db.prepare('SELECT * FROM services WHERE id = ? AND active = 1').bind(serviceId),
    db.prepare('SELECT * FROM availability_rules WHERE enabled = 1 AND (service_id IS NULL OR service_id = ?)').bind(serviceId),
    db.prepare('SELECT * FROM availability_exceptions WHERE date BETWEEN ? AND ?').bind(from,to),
    db.prepare('SELECT booking_date,occupied_start,occupied_end FROM bookings WHERE status = ? AND booking_date BETWEEN ? AND ?').bind('confirmed',from,to),
    db.prepare('SELECT date,starts_at,ends_at FROM availability_blocks WHERE date BETWEEN ? AND ?').bind(from, to),
    db.prepare(`SELECT id,weekdays,start_time,end_time,valid_from,valid_until,status FROM availability_block_series
      WHERE status = 'active' AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?)`).bind(to, from),
    db.prepare('SELECT series_id,exception_date FROM availability_block_exceptions WHERE exception_date BETWEEN ? AND ?').bind(from, to),
    db.prepare('SELECT id,holiday_key,name,rule,month,day,offset_days,date,recurring,enabled,builtin FROM holiday_exclusions WHERE enabled = 1'),
  ]);
  const rules = result[2].results as unknown as (Window & {weekday:number})[];
  const exceptions = result[3].results as unknown as (Exception & {date:string})[];
  const occupied = result[4].results as unknown as {booking_date:string;occupied_start:number;occupied_end:number}[];
  const allBlocks = result[5].results as unknown as (OneOffBlock & { date: string })[];
  const recurringBlocks = result[6].results as unknown as RecurringBlock[];
  const blockExceptions = result[7].results as unknown as BlockException[];
  const holidays = result[8].results as unknown as HolidayRow[];
  const days = [];
  for (let date = from; date <= to; date = addLocalDays(date,1)) {
    const snapshot = {settings:result[0].results[0] as unknown as Settings,service:result[1].results[0] as unknown as Service,
      rules:rules.filter(r => r.weekday === weekday(date)),exceptions:exceptions.filter(e => e.date === date),occupied:occupied.filter(b => b.booking_date === date),
      blocks:allBlocks.filter(b => b.date === date),
      recurringBlocks:recurringBlocks.filter(b => date >= b.valid_from && (!b.valid_until || date <= b.valid_until)),
      blockExceptions:blockExceptions.filter(e => e.exception_date === date),
      holidays};
    const {times} = await availableTimes(db,serviceId,date,now,snapshot);
    if (times.length) days.push({date,slots:times});
  }
  return days;
}

export function outboxStatement(db: D1Database, event: string, entityType: string, entityId: string,
  recipient: string, message: { subject: string; text: string; html: string; replyTo?: string; attachments?: {filename:string;content:string;content_type:string}[] }, now: number, id = crypto.randomUUID()) {
  return db.prepare(`INSERT INTO email_outbox(id,event_type,entity_type,entity_id,recipient,payload,next_attempt_at,created_at)
    VALUES(?,?,?,?,?,?,?,?)`).bind(id, event, entityType, entityId, recipient, JSON.stringify(message), now, now);
}

export async function enqueueEntity(env: CloudflareEnv, entityId: string) {
  const jobs = await query<{ id: string }>(env.DB, 'SELECT id FROM email_outbox WHERE entity_id = ? AND status = ?', entityId, 'pending');
  for (const job of jobs) {
    try { await env.EMAIL_QUEUE.send({ outboxId: job.id }); }
    catch { /* D1 remains canonical; scheduled recovery closes this gap. */ }
  }
}

export async function createD1Booking(env: CloudflareEnv, raw: unknown, key: string, source: 'web' | 'admin' = 'web', now = Date.now()) {
  const parsed = bookingSchema.safeParse(raw);
  if (!parsed.success || !idempotencyKeySchema.safeParse(key).success) throw new ApiError('validation', 422);
  const input: BookingInput = parsed.data;
  const hash = await sha256(JSON.stringify([input.service,input.date,input.time.slice(0,5),input.name,input.email,input.phone ?? null,input.notes ?? null,input.meetingMethodId ?? null]));
  const replay = async () => {
    const b = await lookupBooking(env.DB, key);
    if (b && b.request_hash !== hash) throw new ApiError('idempotency_mismatch', 409);
    return b ? { booking: publicBooking(b), replayed: true } : null;
  };
  const existing = await replay();
  if (existing) return existing;
  const requestedService = await requireBookableService(env.DB, input.service);
  const meetingMethod = await resolveMeetingMethod(env.DB, requestedService.id, input.meetingMethodId, input.phone);
  const date = input.date, time = input.time.slice(0, 5);
  const availability = await availableTimes(env.DB, requestedService.id, date, now);
  if (!availability.times.includes(time)) throw new ApiError('slot_not_open', 409);
  const service = availability.service!;
  const starts = localInstant(date, time), ends = starts + service.duration_minutes * 60_000;
  const occupiedStart = starts - service.buffer_before * 60_000, occupiedEnd = ends + service.buffer_after * 60_000;
  const id = crypto.randomUUID(), endTime = localParts(ends).time;
  const meetingMethodDetails = meetingMethod ? meetingInstructions(meetingMethod, input.phone) : undefined;
  const data = { bookingId: id, serviceName: service.name, date, startTime: time, endTime,
    name: input.name, email: input.email, phone: input.phone, notes: input.notes, siteUrl: env.APP_BASE_URL,
    meetingMethod: meetingMethod?.name, meetingMethodDetails, meetingLocation: meetingMethod?.kind === 'in_person' ? meetingMethod.location : undefined,
    meetingUrl: meetingMethod?.kind === 'video' ? meetingMethod.link : undefined };
  const customer = bookingConfirmationEmail(data, await loadEmailContent(env.DB)), notification = bookingNotificationEmail(data);
  // Use the canonical instants for ICS too, including an end time that falls
  // in the repeated autumn hour. Never re-infer an ambiguous local end time.
  const utcStamp = (value:number) => new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const calendarFile = customer.ics.split(/\r?\n/).map(line => line.startsWith('DTSTART:') ? `DTSTART:${utcStamp(starts)}`
    : line.startsWith('DTEND:') ? `DTEND:${utcStamp(ends)}` : line).join('\r\n');
  const calendarAttachment = {filename:'varaus.ics',content:btoa(String.fromCharCode(...new TextEncoder().encode(calendarFile))),content_type:'text/calendar'};
  const statements = [env.DB.prepare(`INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,customer_phone,
    starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,notes,
    idempotency_key,request_hash,calendar_revision,created_at,updated_at,meeting_method_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id,id,service.id,input.name,input.email,input.phone ?? null,starts,ends,occupiedStart,occupiedEnd,TIMEZONE,date,time,endTime,
      'confirmed',source,input.notes ?? null,key,hash,availability.settings.revision,now,now,meetingMethod?.id ?? null)];
  // Fixed UTC minute locks are independent of editable display granularity.
  statements.push(env.DB.prepare(`INSERT INTO booking_slot_locks(slot_start_utc,booking_id)
    WITH RECURSIVE slots(slot) AS (SELECT ? UNION ALL SELECT slot + 60000 FROM slots WHERE slot + 60000 < ?)
    SELECT slot,? FROM slots`).bind(Math.floor(occupiedStart / 60_000) * 60_000,occupiedEnd,id));
  statements.push(
    outboxStatement(env.DB,'booking-confirmation','booking',id,input.email,{...customer,replyTo: env.EMAIL_REPLY_TO,attachments:[calendarAttachment]},now),
    outboxStatement(env.DB,'booking-admin','booking',id,OWNER_RECIPIENT,{...notification,replyTo: input.email},now),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('booking.created',id,source,now),
  );
  try { await env.DB.batch(statements); }
  catch (error) {
    // A concurrent retry may have committed the same request while we waited.
    const previous = await replay();
    if (previous) return previous;
    const message = String(error);
    if (/SLOT_UNAVAILABLE|booking_slot_locks|CALENDAR_CHANGED/.test(message)) throw new ApiError('slot_taken', 409);
    throw new ApiError('unavailable', 503);
  }
  await enqueueEntity(env, id);
  return { booking: { id, service: service.name, date, startTime: time, endTime, status: 'confirmed', meetingMethod: meetingMethod?.name }, replayed: false };
}
