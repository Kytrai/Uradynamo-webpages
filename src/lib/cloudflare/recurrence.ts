import {
  availabilityBlockSchema, availabilityBlockSeriesSchema, bookingGroupSchema, bookingGroupSlotsSchema, bookingSeriesSchema,
  idempotencyKeySchema, MAX_GROUP_SLOTS, seriesCancelSchema,
  type BookingGroupInput, type BookingSeriesInput,
} from '@/lib/validation';
import { bookingGroupConfirmationEmail, bookingGroupNotificationEmail, escapeHtml } from '@/lib/email/templates';
import { loadEmailContent } from './content';
import { ApiError, first, OWNER_RECIPIENT, query, sha256, type CloudflareEnv } from './types';
import { availableTimes, enqueueEntity, outboxStatement, requireBookableService, type Service, type Settings } from './booking';
import { addLocalDays, localInstant, localParts, TIMEZONE, weekday } from './time';
import { meetingInstructions } from '@/lib/booking/meeting';
import { resolveMeetingMethod } from './meeting-methods';
import { cancelReminders } from './outbox';

/** Hard caps: a D1 batch is one atomic transaction, so series must fit in it. */
export const MAX_SERIES_OCCURRENCES = 40;
export { MAX_GROUP_SLOTS };

export type Conflict = { date: string; time: string; reason: string };

/**
 * Expand a weekly recurrence into concrete dates (Helsinki wall dates).
 * - `intervalWeeks`: every N weeks, anchored at the Monday of startDate's week.
 * - `weekdays`: ISO weekdays (1 = Monday … 7 = Sunday).
 * - Terminates at `endDate` (inclusive) and/or after `count` occurrences.
 * Days before startDate never match. DST-ambiguous occurrences are kept here
 * and reported as conflicts by the caller (never silently skipped).
 */
export function expandRecurrence(
  startDate: string, weekdays: number[], intervalWeeks: number, endDate?: string, count?: number,
): string[] {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  const lead = weekday(startDate) - 1; // days from anchor Monday to startDate
  const out: string[] = [];
  for (let offset = 0; offset < 732; offset++) {
    const date = addLocalDays(startDate, offset);
    if (endDate && date > endDate) break;
    if (count !== undefined && out.length >= count) break;
    const weekIndex = Math.floor((offset + lead) / 7);
    if (weekIndex % intervalWeeks !== 0) continue;
    if (!days.includes(weekday(date))) continue;
    out.push(date);
  }
  return out;
}

function toMin(v: string) { return Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)); }

/** Why is `time` on `date` unavailable? Slots stay stored; only the reason is derived. */
async function classifyConflict(
  db: D1Database, service: Service, settings: Settings, date: string, time: string, now: number,
  availability?: Awaited<ReturnType<typeof availableTimes>> | null,
): Promise<string> {
  let starts: number;
  try { starts = localInstant(date, time); }
  catch { return 'invalid_time'; }
  const today = localParts(now).date;
  if (date < today) return 'past';
  if (date > addLocalDays(today, settings.max_days_ahead)) return 'beyond_horizon';
  if (starts < now + settings.min_notice_minutes * 60_000) return 'too_soon';
  availability ??= await availableTimes(db, service.id, date, now).catch(() => null);
  if (!availability) return 'slot_not_open';
  if (availability.times.includes(time)) return 'available';
  if (availability.holiday) return 'holiday';
  if (availability.exceptions.some(e => e.kind === 'closed' && !e.start_time)) return 'closed';
  const ends = starts + service.duration_minutes * 60_000;
  const occupiedStart = starts - service.buffer_before * 60_000;
  const occupiedEnd = ends + service.buffer_after * 60_000;
  const openings: { start_time: string; end_time: string }[] = [];
  for (const e of availability.exceptions) {
    if (e.kind === 'open' && e.start_time && e.end_time) openings.push({ start_time: e.start_time, end_time: e.end_time });
  }
  const windows: { start_time: string; end_time: string }[] = openings.length ? openings : availability.rules;
  const inside = windows.some(w => {
    try {
      return localInstant(date, w.start_time) <= occupiedStart && localInstant(date, w.end_time) >= occupiedEnd;
    } catch { return false; }
  });
  if (!inside) return 'not_open';
  if (availability.occupied.some(b => b.occupied_start < occupiedEnd && b.occupied_end > occupiedStart)) return 'slot_taken';
  if ((availability.blocks ?? []).some(b => b.starts_at < occupiedEnd && b.ends_at > occupiedStart)) return 'blocked';
  if ((availability.recurringBlocks ?? []).some(b => {
    const skipped = new Set((availability.blockExceptions ?? []).map(e => `${e.series_id}:${e.exception_date}`));
    if (b.valid_from > date || (b.valid_until && date > b.valid_until)) return false;
    if (skipped.has(`${b.id}:${date}`)) return false;
    let days: number[] = [];
    try { days = JSON.parse(b.weekdays) as number[]; } catch { return false; }
    return days.includes(weekday(date))
      && toMin(time) - service.buffer_before < toMin(b.end_time)
      && toMin(time) + service.duration_minutes + service.buffer_after > toMin(b.start_time);
  })) return 'blocked';
  if (availability.exceptions.some(e => {
    if (e.kind !== 'closed' || !e.start_time || !e.end_time) return false;
    try { return localInstant(date, e.start_time) < occupiedEnd && localInstant(date, e.end_time) > occupiedStart; }
    catch { return true; }
  })) return 'closed';
  return 'slot_not_open';
}

export async function detectConflicts(
  db: D1Database, service: Service, settings: Settings, slots: { date: string; time: string }[], now: number,
): Promise<Conflict[]> {
  const conflicts: Conflict[] = [];
  const seen = new Set<string>();
  for (const slot of slots) {
    const key = `${slot.date}T${slot.time}`;
    if (seen.has(key)) { conflicts.push({ ...slot, reason: 'duplicate_slot' }); continue; }
    seen.add(key);
    const availability = await availableTimes(db, service.id, slot.date, now).catch(() => null);
    if (availability?.times.includes(slot.time)) continue;
    conflicts.push({ ...slot, reason: await classifyConflict(db, service, settings, slot.date, slot.time, now, availability ?? undefined) });
  }
  return conflicts;
}

const seriesHash = (v: unknown) => sha256(JSON.stringify(v));

const resolveService = (db: D1Database, slug: string) => requireBookableService(db, slug);

async function settingsOf(db: D1Database) {
  const settings = await first<Settings>(db, 'SELECT * FROM booking_settings WHERE id = 1');
  if (!settings) throw new ApiError('unavailable', 503);
  return settings;
}

function lockInsert(db: D1Database, occupiedStart: number, occupiedEnd: number, bookingId: string) {
  return db.prepare(`INSERT INTO booking_slot_locks(slot_start_utc,booking_id)
    WITH RECURSIVE slots(slot) AS (SELECT ? UNION ALL SELECT slot + 60000 FROM slots WHERE slot + 60000 < ?)
    SELECT slot,? FROM slots`).bind(Math.floor(occupiedStart / 60_000) * 60_000, occupiedEnd, bookingId);
}

function occurrenceInserts(db: D1Database, o: {
  id: string; serviceId: string; name: string; email: string; phone: string | null; notes: string | null;
  starts: number; ends: number; occupiedStart: number; occupiedEnd: number;
  date: string; time: string; endTime: string; key: string; hash: string; revision: number; now: number;
  seriesId: string | null; occurrenceIndex: number | null; groupId: string | null; source: string;
  meetingMethodId: string | null;
}) {
  return [
    db.prepare(`INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,customer_phone,
      starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,notes,
      idempotency_key,request_hash,calendar_revision,created_at,updated_at,series_id,occurrence_index,group_id,meeting_method_id)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(o.id, o.id, o.serviceId, o.name, o.email, o.phone, o.starts, o.ends, o.occupiedStart, o.occupiedEnd,
        TIMEZONE, o.date, o.time, o.endTime, 'confirmed', o.source, o.notes, o.key, o.hash, o.revision, o.now, o.now,
        o.seriesId, o.occurrenceIndex, o.groupId, o.meetingMethodId),
    lockInsert(db, o.occupiedStart, o.occupiedEnd, o.id),
  ];
}

function summaryEmail(
  kind: 'series', serviceName: string, lines: string[], name: string, siteUrl: string,
  meeting?: { name: string; details: string },
) {
  const subject = kind === 'series'
    ? `Varausvahvistus: ${serviceName} (${lines.length} kertaa)`
    : `Varausvahvistus: ${serviceName} (${lines.length} aikaa)`;
  const meetingLines = meeting ? `\n\nTapaamistapa: ${meeting.name}${meeting.details ? `\nTapaamisen ohjeet: ${meeting.details}` : ''}` : '';
  const text = `Hei ${name}, kiitos varauksesta! Varaamasi ajat (${serviceName}):\n\n${lines.join('\n')}${meetingLines}\n\nTervetuloa! Lisätiedot: ${siteUrl}/ajanvaraus`;
  const html = `<p>Hei ${escapeHtml(name)}, kiitos varauksesta! Varaamasi ajat (${escapeHtml(serviceName)}):</p><ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>${meeting ? `<p>Tapaamistapa: ${escapeHtml(meeting.name)}${meeting.details ? `<br>Tapaamisen ohjeet: ${escapeHtml(meeting.details)}` : ''}</p>` : ''}`;
  return { subject, text, html };
}

async function buildOccurrence(
  db: D1Database, service: Service, date: string, time: string,
): Promise<{ starts: number; ends: number; occupiedStart: number; occupiedEnd: number; endTime: string }> {
  const starts = localInstant(date, time);
  const ends = starts + service.duration_minutes * 60_000;
  return {
    starts, ends,
    occupiedStart: starts - service.buffer_before * 60_000,
    occupiedEnd: ends + service.buffer_after * 60_000,
    endTime: localParts(ends).time,
  };
}

export type SeriesResult = {
  seriesId: string; service: string; occurrences: { id: string; date: string; startTime: string; endTime: string }[];
  replayed: boolean;
};

async function replaySeries(db: D1Database, key: string, hash: string) {
  const row = await first<{ id: string; request_hash: string }>(db, 'SELECT id,request_hash FROM booking_series WHERE idempotency_key = ?', key);
  if (!row) return null;
  if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch', 409);
  const occurrences = await query<{ id: string; booking_date: string; start_time: string; end_time: string; service_name: string }>(db,
    `SELECT b.id,b.booking_date,b.start_time,b.end_time,s.name AS service_name FROM bookings b
     JOIN services s ON s.id = b.service_id WHERE b.series_id = ? ORDER BY b.booking_date,b.start_time`, row.id);
  return {
    seriesId: row.id, service: occurrences[0]?.service_name ?? '',
    occurrences: occurrences.map(o => ({ id: o.id, date: o.booking_date, startTime: o.start_time, endTime: o.end_time })),
    replayed: true,
  } satisfies SeriesResult;
}

/** Shared validation + expansion for series preview and creation (one truth). */
async function resolveSeriesPlan(db: D1Database, raw: unknown) {
  const parsed = bookingSeriesSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('validation', 422);
  const input: BookingSeriesInput = parsed.data;
  const weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b);
  const service = await resolveService(db, input.service);
  const settings = await settingsOf(db);
  const dates = expandRecurrence(input.startDate, weekdays, input.intervalWeeks, input.endDate, input.occurrences);
  if (!dates.length) throw new ApiError('validation', 422);
  if (input.endDate && dates.some(d => input.endDate && d > input.endDate)) throw new ApiError('validation', 422);
  const slots = dates.map(date => ({ date, time: input.time }));
  const timed = await Promise.all(slots.map(async s =>
    ({ date: s.date, startTime: s.time, endTime: await buildOccurrence(db, service, s.date, s.time).then(i => i.endTime).catch(() => '??:??') })));
  return { input, weekdays, service, settings, dates, slots, timed };
}

export type SeriesPreview = {
  occurrences: { date: string; startTime: string; endTime: string }[];
  occurrenceCount: number; conflicts: Conflict[]; tooMany: boolean;
};

/** Authoritative preview: same expansion and conflict logic as creation, writes nothing. */
export async function previewBookingSeries(env: CloudflareEnv, raw: unknown, now = Date.now()): Promise<SeriesPreview> {
  const { service, settings, dates, slots, timed } = await resolveSeriesPlan(env.DB, raw);
  if (dates.length > MAX_SERIES_OCCURRENCES) {
    return { occurrences: timed.slice(0, 10), occurrenceCount: dates.length, conflicts: [], tooMany: true };
  }
  const conflicts = await detectConflicts(env.DB, service, settings, slots, now);
  return { occurrences: timed, occurrenceCount: dates.length, conflicts, tooMany: false };
}

export async function createBookingSeries(
  env: CloudflareEnv, raw: unknown, key: string, source: 'web' | 'admin' = 'admin', now = Date.now(),
): Promise<SeriesResult> {
  return createBookingSeriesAttempt(env, raw, key, source, now, true);
}

async function createBookingSeriesAttempt(
  env: CloudflareEnv, raw: unknown, key: string, source: 'web' | 'admin', now: number, retryCalendar: boolean,
): Promise<SeriesResult> {
  if (!idempotencyKeySchema.safeParse(key).success) throw new ApiError('validation', 422);
  const { input, weekdays, service, settings, dates, slots } = await resolveSeriesPlan(env.DB, raw);
  const meetingMethod = await resolveMeetingMethod(env.DB, service.id, input.meetingMethodId, input.phone);
  const hash = await seriesHash(['series', input.service, input.startDate, input.time, weekdays,
    input.intervalWeeks, input.endDate ?? null, input.occurrences ?? null,
    input.name, input.email, input.phone ?? null, input.notes ?? null, input.meetingMethodId ?? null]);
  const replayed = await replaySeries(env.DB, key, hash);
  if (replayed) return replayed;

  if (dates.length > MAX_SERIES_OCCURRENCES) throw new ApiError('too_many_occurrences', 422);
  const conflicts = await detectConflicts(env.DB, service, settings, slots, now);
  if (conflicts.length) throw new ApiError('series_conflict', 409, { conflicts, occurrenceCount: slots.length });

  const seriesId = crypto.randomUUID();
  // The parent insert bumps booking_settings.revision via trigger, so the
  // occurrence rows carry revision + 1: they were validated against the
  // calendar that includes this very series. A concurrent calendar change
  // still fails the check, exactly as for single bookings.
  const occurrenceRevision = settings.revision + 1;
  const statements = [env.DB.prepare(`INSERT INTO booking_series(id,service_id,customer_name,customer_email,customer_phone,notes,
    timezone,start_date,start_time,recurrence_interval,weekdays,recurrence_end_date,recurrence_count,occurrence_count,
    status,idempotency_key,request_hash,calendar_revision,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(seriesId, service.id, input.name, input.email, input.phone ?? null,
    input.notes ?? null, TIMEZONE, input.startDate, input.time, input.intervalWeeks, JSON.stringify(weekdays),
    input.endDate ?? null, input.occurrences ?? null, dates.length, 'active', key, hash, settings.revision, now, now)];

  const created: SeriesResult['occurrences'] = [];
  for (let i = 0; i < dates.length; i++) {
    const inst = await buildOccurrence(env.DB, service, dates[i], input.time);
    const id = crypto.randomUUID();
    created.push({ id, date: dates[i], startTime: input.time, endTime: inst.endTime });
    statements.push(...occurrenceInserts(env.DB, {
      id, serviceId: service.id, name: input.name, email: input.email, phone: input.phone ?? null, notes: input.notes ?? null,
      starts: inst.starts, ends: inst.ends, occupiedStart: inst.occupiedStart, occupiedEnd: inst.occupiedEnd,
      date: dates[i], time: input.time, endTime: inst.endTime, key: crypto.randomUUID(), hash,
      revision: occurrenceRevision, now, seriesId, occurrenceIndex: i, groupId: null, source,
      meetingMethodId: meetingMethod?.id ?? null,
    }));
  }
  const lines = created.map(o => `${o.date} klo ${o.startTime}–${o.endTime}`);
  const meeting = meetingMethod ? { name: meetingMethod.name, details: meetingInstructions(meetingMethod, input.phone) } : undefined;
  const ownerMeeting = meeting
    ? `<p>Tapaamistapa: ${escapeHtml(meeting.name)}${meeting.details ? `<br>Tapaamisen ohjeet: ${escapeHtml(meeting.details)}` : ''}</p>`
    : '';
  const customer = summaryEmail('series', service.name, lines, input.name, env.APP_BASE_URL, meeting);
  const owner: typeof customer & { replyTo?: string } = {
    subject: `Uusi sarjavaraus: ${service.name} (${created.length} kertaa) – ${input.name}`,
    text: `Sarjavaraus (${service.name}) asiakkaalle ${input.name} <${input.email}>:\n\n${lines.join('\n')}${meeting ? `\n\nTapaamistapa: ${meeting.name}${meeting.details ? `\nTapaamisen ohjeet: ${meeting.details}` : ''}` : ''}`,
    html: `<p>Sarjavaraus (${escapeHtml(service.name)}) asiakkaalle ${escapeHtml(input.name)}.</p><ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>${ownerMeeting}`,
  };
  statements.push(
    outboxStatement(env.DB, 'booking-series-confirmation', 'booking_series', seriesId, input.email, { ...customer, replyTo: env.EMAIL_REPLY_TO }, now),
    outboxStatement(env.DB, 'booking-series-admin', 'booking_series', seriesId, 'owner', { ...owner, replyTo: input.email }, now),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('booking_series.created', seriesId, source, now),
  );
  try { await env.DB.batch(statements); }
  catch (error) {
    const previous = await replaySeries(env.DB, key, hash).catch(() => null);
    if (previous) return previous;
    const message = String(error);
    // D1 rolls back the whole batch. Re-resolve service, availability and
    // revision once when an unrelated calendar write invalidated the plan.
    if (retryCalendar && /CALENDAR_CHANGED/.test(message)) {
      return createBookingSeriesAttempt(env, raw, key, source, now, false);
    }
    if (/SLOT_UNAVAILABLE|booking_slot_locks|CALENDAR_CHANGED|BLOCKED|BLOCK_CONFLICT/.test(message)) {
      const fresh = await detectConflicts(env.DB, service, await settingsOf(env.DB), slots, now).catch(() => []);
      throw new ApiError('series_conflict', 409, { conflicts: fresh.length ? fresh : slots.map(s => ({ ...s, reason: 'slot_taken' })), occurrenceCount: slots.length });
    }
    throw new ApiError('unavailable', 503);
  }
  await enqueueEntity(env, seriesId);
  return { seriesId, service: service.name, occurrences: created, replayed: false };
}

export type GroupResult = {
  groupId: string; service: string; occurrences: { id: string; date: string; startTime: string; endTime: string }[];
  replayed: boolean;
};

async function replayGroup(db: D1Database, key: string, hash: string): Promise<GroupResult | null> {
  const row = await first<{ id: string; request_hash: string }>(db, 'SELECT id,request_hash FROM booking_groups WHERE idempotency_key = ?', key);
  if (!row) return null;
  if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch', 409);
  const occurrences = await query<{ id: string; booking_date: string; start_time: string; end_time: string; service_name: string }>(db,
    `SELECT b.id,b.booking_date,b.start_time,b.end_time,s.name AS service_name FROM bookings b
     JOIN services s ON s.id = b.service_id WHERE b.group_id = ? ORDER BY b.booking_date,b.start_time`, row.id);
  return {
    groupId: row.id, service: occurrences[0]?.service_name ?? '',
    occurrences: occurrences.map(o => ({ id: o.id, date: o.booking_date, startTime: o.start_time, endTime: o.end_time })),
    replayed: true,
  };
}

async function resolveGroupPlan(db: D1Database, raw: unknown, schema: typeof bookingGroupSchema | typeof bookingGroupSlotsSchema = bookingGroupSchema) {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError('validation', 422);
  const input = parsed.data as BookingGroupInput;
  const normalized = [...input.slots].map(s => ({ date: s.date, time: s.time })).sort((a, b) =>
    a.date === b.date ? (a.time < b.time ? -1 : 1) : (a.date < b.date ? -1 : 1));
  const service = await resolveService(db, input.service);
  const settings = await settingsOf(db);
  const timed = await Promise.all(normalized.map(async (s, i) =>
    ({ ...s, endTime: await buildOccurrence(db, service, s.date, s.time).then(o => o.endTime).catch(() => '??:??'), index: i })));
  return { input, normalized, service, settings, timed };
}

/** All conflict rules for a multi-slot request, shared by preview and creation. */
async function checkGroupSlots(
  db: D1Database, service: Service, settings: Settings, normalized: { date: string; time: string }[], now: number,
): Promise<Conflict[]> {
  const conflicts = await detectConflicts(db, service, settings, normalized, now);
  // Slots within one request must not overlap each other either.
  const spans = await Promise.all(normalized.map(async s => {
    try {
      const starts = localInstant(s.date, s.time);
      return { ...s, start: starts - service.buffer_before * 60_000, end: starts + (service.duration_minutes + service.buffer_after) * 60_000 };
    } catch { return { ...s, start: NaN, end: NaN }; }
  }));
  for (let i = 0; i < spans.length && !conflicts.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      if (Number.isNaN(spans[i].start) || Number.isNaN(spans[j].start)) continue;
      if (spans[i].start < spans[j].end && spans[i].end > spans[j].start) {
        conflicts.push({ date: spans[j].date, time: spans[j].time, reason: 'overlap_in_request' });
      }
    }
  }
  return conflicts;
}

export type GroupPreview = SeriesPreview;

/**
 * Authoritative preview for a multi-slot request. Writes nothing.
 * `slotsOnly`: the public pre-submit check needs only service + slots
 * (customer details are validated once, at creation).
 */
export async function previewBookingGroup(env: CloudflareEnv, raw: unknown, now = Date.now(), slotsOnly = false): Promise<GroupPreview> {
  const { service, settings, normalized, timed } = await resolveGroupPlan(env.DB, raw, slotsOnly ? bookingGroupSlotsSchema : bookingGroupSchema);
  const conflicts = await checkGroupSlots(env.DB, service, settings, normalized, now);
  return {
    occurrences: timed.map(t => ({ date: t.date, startTime: t.time, endTime: t.endTime })),
    occurrenceCount: normalized.length, conflicts, tooMany: false,
  };
}

/** Several explicit times booked atomically as one request. All or nothing. */
export async function createBookingGroup(
  env: CloudflareEnv, raw: unknown, key: string, source: 'web' | 'admin' = 'admin', now = Date.now(),
): Promise<GroupResult> {
  return createBookingGroupAttempt(env, raw, key, source, now, true);
}

async function createBookingGroupAttempt(
  env: CloudflareEnv, raw: unknown, key: string, source: 'web' | 'admin', now: number, retryCalendar: boolean,
): Promise<GroupResult> {
  if (!idempotencyKeySchema.safeParse(key).success) throw new ApiError('validation', 422);
  const { input, normalized, service, settings } = await resolveGroupPlan(env.DB, raw);
  const meetingMethod = await resolveMeetingMethod(env.DB, service.id, input.meetingMethodId, input.phone);
  const hash = await seriesHash(['group', input.service, normalized, input.name, input.email, input.phone ?? null, input.notes ?? null, input.meetingMethodId ?? null]);
  const replayed = await replayGroup(env.DB, key, hash);
  if (replayed) return replayed;

  const conflicts = await checkGroupSlots(env.DB, service, settings, normalized, now);
  if (conflicts.length) throw new ApiError('group_conflict', 409, { conflicts, occurrenceCount: normalized.length });

  const groupId = crypto.randomUUID();
  // See createBookingSeries: the parent insert bumps the calendar revision.
  const occurrenceRevision = settings.revision + 1;
  const statements = [env.DB.prepare(`INSERT INTO booking_groups(id,service_id,customer_name,customer_email,customer_phone,notes,
    timezone,status,occurrence_count,idempotency_key,request_hash,calendar_revision,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(groupId, service.id, input.name, input.email, input.phone ?? null,
    input.notes ?? null, TIMEZONE, 'active', normalized.length, key, hash, settings.revision, now, now)];
  const created: GroupResult['occurrences'] = [];
  for (let i = 0; i < normalized.length; i++) {
    const inst = await buildOccurrence(env.DB, service, normalized[i].date, normalized[i].time);
    const id = crypto.randomUUID();
    created.push({ id, date: normalized[i].date, startTime: normalized[i].time, endTime: inst.endTime });
    statements.push(...occurrenceInserts(env.DB, {
      id, serviceId: service.id, name: input.name, email: input.email, phone: input.phone ?? null, notes: input.notes ?? null,
      starts: inst.starts, ends: inst.ends, occupiedStart: inst.occupiedStart, occupiedEnd: inst.occupiedEnd,
      date: normalized[i].date, time: normalized[i].time, endTime: inst.endTime, key: crypto.randomUUID(), hash,
      revision: occurrenceRevision, now, seriesId: null, occurrenceIndex: i, groupId, source,
      meetingMethodId: meetingMethod?.id ?? null,
    }));
  }
  // One confirmation lists every appointment; one owner notification. Both are
  // committed in the same batch as the bookings, so delivery problems can
  // never undo the booking and a replay never creates a second message.
  const emailData = { groupId, serviceName: service.name, occurrences: created, name: input.name, email: input.email,
    phone: input.phone, notes: input.notes, siteUrl: env.APP_BASE_URL,
    meetingMethod: meetingMethod?.name,
    meetingMethodDetails: meetingMethod ? meetingInstructions(meetingMethod, input.phone) : undefined,
    meetingLocation: meetingMethod?.kind === 'in_person' ? meetingMethod.location : undefined,
    meetingUrl: meetingMethod?.kind === 'video' ? meetingMethod.link : undefined };
  statements.push(
    outboxStatement(env.DB, 'booking-group-confirmation', 'booking_group', groupId, input.email,
      { ...bookingGroupConfirmationEmail(emailData, await loadEmailContent(env.DB)), replyTo: env.EMAIL_REPLY_TO }, now),
    outboxStatement(env.DB, 'booking-group-admin', 'booking_group', groupId, OWNER_RECIPIENT,
      { ...bookingGroupNotificationEmail(emailData), replyTo: input.email }, now),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('booking_group.created', groupId, source, now),
  );
  try { await env.DB.batch(statements); }
  catch (error) {
    const previous = await replayGroup(env.DB, key, hash).catch(() => null);
    if (previous) return previous;
    if (retryCalendar && /CALENDAR_CHANGED/.test(String(error))) {
      return createBookingGroupAttempt(env, raw, key, source, now, false);
    }
    if (/SLOT_UNAVAILABLE|booking_slot_locks|CALENDAR_CHANGED|BLOCKED|BLOCK_CONFLICT/.test(String(error))) {
      const fresh = await detectConflicts(env.DB, service, await settingsOf(env.DB), normalized, now).catch(() => []);
      throw new ApiError('group_conflict', 409, { conflicts: fresh.length ? fresh : normalized.map(s => ({ ...s, reason: 'slot_taken' })), occurrenceCount: normalized.length });
    }
    throw new ApiError('unavailable', 503);
  }
  await enqueueEntity(env, groupId);
  return { groupId, service: service.name, occurrences: created, replayed: false };
}

/** Public status of a group request by its idempotency key (reload / lost-connection recovery). */
export async function lookupBookingGroup(db: D1Database, key: string): Promise<(Omit<GroupResult, 'replayed'> & { status: string }) | null> {
  const row = await first<{ id: string; status: string }>(db, 'SELECT id,status FROM booking_groups WHERE idempotency_key = ?', key);
  if (!row) return null;
  const occurrences = await query<{ id: string; booking_date: string; start_time: string; end_time: string; service_name: string }>(db,
    `SELECT b.id,b.booking_date,b.start_time,b.end_time,s.name AS service_name FROM bookings b
     JOIN services s ON s.id = b.service_id WHERE b.group_id = ? ORDER BY b.booking_date,b.start_time`, row.id);
  return {
    groupId: row.id, status: row.status, service: occurrences[0]?.service_name ?? '',
    occurrences: occurrences.map(o => ({ id: o.id, date: o.booking_date, startTime: o.start_time, endTime: o.end_time })),
  };
}

export type CancelMode = 'single' | 'future' | 'all';

type SeriesBooking = {
  id: string; booking_date: string; start_time: string; end_time: string; starts_at: number;
  customer_name: string; customer_email: string; service_name: string;
};

/**
 * Safe cancellation. History is preserved (status flips, rows stay, locks are
 * released by the existing trigger). Past occurrences are never touched.
 */
export async function cancelSeries(
  env: CloudflareEnv, seriesId: string, raw: unknown, actor = 'owner', now = Date.now(),
): Promise<{ seriesId: string; mode: CancelMode; cancelled: { id: string; date: string; startTime: string }[] }> {
  const parsed = seriesCancelSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('validation', 422);
  const { mode, date, reason } = parsed.data;
  const series = await first<{ id: string; start_date: string; recurrence_end_date: string | null; status: string }>(
    env.DB, 'SELECT id,start_date,recurrence_end_date,status FROM booking_series WHERE id = ?', seriesId);
  if (!series) throw new ApiError('not_found', 404);
  if (series.status === 'cancelled') throw new ApiError('cannot_cancel', 409);
  const upcoming = await query<SeriesBooking>(env.DB,
    `SELECT b.id,b.booking_date,b.start_time,b.end_time,b.starts_at,b.customer_name,b.customer_email,s.name AS service_name
     FROM bookings b JOIN services s ON s.id = b.service_id
     WHERE b.series_id = ? AND b.status = 'confirmed' AND b.starts_at > ? ORDER BY b.booking_date,b.start_time`, seriesId, now);
  let targets: SeriesBooking[];
  if (mode === 'single') targets = upcoming.filter(b => b.booking_date === date);
  else if (mode === 'future') targets = upcoming.filter(b => b.booking_date >= date);
  else targets = upcoming;
  if (!targets.length) {
    const anyOnDate = mode !== 'all' && await first<{ id: string }>(env.DB,
      'SELECT id FROM bookings WHERE series_id = ? AND booking_date = ?', seriesId, date);
    throw new ApiError(anyOnDate ? 'cannot_cancel' : 'not_found', anyOnDate ? 409 : 404);
  }

  const statements: ReturnType<D1Database['prepare']>[] = [];
  const updateIndexes: number[] = [];
  for (const t of targets) {
    updateIndexes.push(statements.length);
    statements.push(env.DB.prepare(`UPDATE bookings SET status = 'cancelled',cancelled_at = ?,updated_at = ?
      WHERE id = ? AND status = 'confirmed' AND starts_at > ?`).bind(now, now, t.id, now));
    // A reminder already queued for this appointment must not be sent.
    statements.push(cancelReminders(env.DB, t.id));
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO booking_series_exceptions(id,series_id,exception_date,action,booking_id,reason,created_at)
      VALUES(?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), seriesId, t.booking_date, 'cancelled', t.id, reason ?? '', now));
  }
  if (mode === 'all') {
    statements.push(env.DB.prepare(`UPDATE booking_series SET status = 'cancelled',cancelled_at = ?,updated_at = ? WHERE id = ?`).bind(now, now, seriesId));
  } else if (mode === 'future') {
    const previousDay = addLocalDays(date, -1);
    if (previousDay < series.start_date) {
      statements.push(env.DB.prepare(`UPDATE booking_series SET status = 'cancelled',cancelled_at = ?,updated_at = ? WHERE id = ?`).bind(now, now, seriesId));
    } else {
      const truncated = series.recurrence_end_date && series.recurrence_end_date < previousDay ? series.recurrence_end_date : previousDay;
      statements.push(env.DB.prepare(`INSERT OR IGNORE INTO booking_series_exceptions(id,series_id,exception_date,action,reason,created_at)
        VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(), seriesId, date, 'truncated', reason ?? '', now));
      statements.push(env.DB.prepare(`UPDATE booking_series SET recurrence_end_date = ?,updated_at = ? WHERE id = ?`).bind(truncated, now, seriesId));
    }
  } else {
    statements.push(env.DB.prepare(`UPDATE booking_series SET updated_at = ? WHERE id = ?`).bind(now, seriesId));
  }
  const first_ = targets[0];
  const lines = targets.map(t => `${t.booking_date} klo ${t.start_time}–${t.end_time}`);
  const message = {
    subject: `Varaus peruttu: ${first_.service_name} (${targets.length} ${targets.length === 1 ? 'kerta' : 'kertaa'})`,
    text: `Hei ${first_.customer_name}, seuraavat ajat on peruttu:\n\n${lines.join('\n')}${reason ? `\n\nSyy: ${reason}` : ''}`,
    html: `<p>Hei ${escapeHtml(first_.customer_name)}, seuraavat ajat on peruttu:</p><ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>${reason ? `<p>Syy: ${escapeHtml(reason)}` : ''}`,
    replyTo: env.EMAIL_REPLY_TO,
  };
  const adminMessage = {
    subject: `Varaus peruttu (ylläpito): ${first_.service_name} (${targets.length} ${targets.length === 1 ? 'kerta' : 'kertaa'}) – ${first_.customer_name}`,
    text: `Seuraavat varausajat on peruttu.\n\nPalvelu: ${first_.service_name}\nAsiakas: ${first_.customer_name}\nSähköposti: ${first_.customer_email}\nAjat:\n${lines.join('\n')}${reason ? `\nSyy: ${reason}` : ''}\n\nKalenteri: ${env.APP_BASE_URL}/admin/kalenteri`,
    html: `<p>Seuraavat varausajat on peruttu.</p><p>Palvelu: ${escapeHtml(first_.service_name)}<br>Asiakas: ${escapeHtml(first_.customer_name)}<br>Sähköposti: ${escapeHtml(first_.customer_email)}</p><ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>${reason ? `<p>Syy: ${escapeHtml(reason)}</p>` : ''}<p>Kalenteri: ${escapeHtml(env.APP_BASE_URL)}/admin/kalenteri</p>`,
    replyTo: first_.customer_email,
  };
  // Every cancellation is its own email event. email_outbox is unique per
  // (event, entity), so the entity is "<series>:<cancellation>": a series can be
  // cancelled in several steps (one date, then another, then the rest) and each
  // step gets exactly one message with its own provider idempotency key.
  const cancellationEntity = `${seriesId}:${crypto.randomUUID()}`;
  statements.push(
    outboxStatement(env.DB, 'booking-series-cancellation', 'booking_series', cancellationEntity, first_.customer_email, message, now),
    outboxStatement(env.DB, 'booking-series-cancellation-admin', 'booking_series', cancellationEntity, OWNER_RECIPIENT, adminMessage, now),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind(`booking_series.cancelled:${mode}`, seriesId, actor, now),
  );
  const results = await env.DB.batch(statements);
  // Sum the UPDATE statements; they are no longer at a fixed stride because
  // each target also deletes a queued reminder.
  let changed = 0;
  for (const i of updateIndexes) {
    changed += (results[i].meta as unknown as { changes: number }).changes ?? 0;
  }
  if (!changed) throw new ApiError('cannot_cancel', 409);
  await enqueueEntity(env, cancellationEntity);
  return { seriesId, mode, cancelled: targets.map(t => ({ id: t.id, date: t.booking_date, startTime: t.start_time })) };
}

/** One-off availability block. Never overwrites a booking: pre-check + DB trigger. */
export async function createAvailabilityBlock(env: CloudflareEnv, raw: unknown, now = Date.now()) {
  const parsed = availabilityBlockSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('validation', 422);
  const { date, start, end, reason } = parsed.data;
  let startsAt: number, endsAt: number;
  try { startsAt = localInstant(date, start); endsAt = localInstant(date, end); }
  catch { throw new ApiError('validation', 422); }
  if (endsAt <= startsAt) throw new ApiError('validation', 422);
  const overlapping = await query<{ id: string; booking_date: string; start_time: string }>(env.DB,
    `SELECT id,booking_date,start_time FROM bookings WHERE status = 'confirmed'
     AND occupied_start < ? AND occupied_end > ? LIMIT 10`, endsAt, startsAt);
  if (overlapping.length) throw new ApiError('block_conflict', 409, { bookings: overlapping });
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO availability_blocks(id,date,start_time,end_time,starts_at,ends_at,reason,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).bind(id, date, start, end, startsAt, endsAt, reason, now),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability_block.created', id, 'owner', now),
    ]);
  } catch (error) {
    if (/BLOCK_CONFLICT/.test(String(error))) throw new ApiError('block_conflict', 409, { bookings: overlapping });
    throw new ApiError('unavailable', 503);
  }
  return { id, date, start, end };
}

type BlockPlan = {
  days: number[]; start: string; end: string; validFrom: string; validUntil: string | undefined;
  reason: string; windowEnd: string; openEnded: boolean;
};

async function resolveBlockPlan(raw: unknown): Promise<BlockPlan> {
  const parsed = availabilityBlockSeriesSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('validation', 422);
  const { weekdays: rawDays, start, end, validFrom, validUntil, reason } = parsed.data;
  const days = [...new Set(rawDays)].sort((a, b) => a - b);
  const openEnded = validUntil === undefined;
  const windowEnd = validUntil ?? addLocalDays(validFrom, 365);
  if (windowEnd < validFrom || windowEnd > addLocalDays(validFrom, 366)) throw new ApiError('validation', 422);
  return { days, start, end, validFrom, validUntil, reason, windowEnd, openEnded };
}

async function blockConflicts(db: D1Database, plan: BlockPlan) {
  const clashes = await query<{
    id: string; booking_date: string; start_time: string; end_time: string; buffer_before: number; buffer_after: number;
  }>(db, `SELECT b.id,b.booking_date,b.start_time,b.end_time,s.buffer_before,s.buffer_after FROM bookings b
    JOIN services s ON s.id = b.service_id WHERE b.status = 'confirmed' AND b.booking_date BETWEEN ? AND ?`, plan.validFrom, plan.windowEnd);
  return clashes.filter(b =>
    plan.days.includes(weekday(b.booking_date))
    && toMin(b.start_time) - b.buffer_before < toMin(plan.end)
    && toMin(b.end_time) + b.buffer_after > toMin(plan.start));
}

/**
 * Concrete dates a weekly block rule covers. Pure date math on the same
 * weekday rule the database trigger enforces, so preview, creation and
 * availability can never disagree.
 */
export function expandBlockDates(days: number[], validFrom: string, windowEnd: string, cap = 200): { dates: string[]; totalCount: number; capped: boolean } {
  const set = new Set(days);
  const dates: string[] = [];
  let total = 0;
  for (let date = validFrom; date <= windowEnd; date = addLocalDays(date, 1)) {
    if (!set.has(weekday(date))) continue;
    total++;
    if (dates.length < cap) dates.push(date);
  }
  return { dates, totalCount: total, capped: total > dates.length };
}

export type BlockPreview = {
  dates: string[]; totalCount: number; capped: boolean; openEnded: boolean;
  conflicts: { id: string; date: string; time: string }[]; conflictTotal: number;
};

/** Authoritative block preview: same rule and conflict logic as creation. Writes nothing. */
export async function previewBlockSeries(env: CloudflareEnv, raw: unknown): Promise<BlockPreview> {
  const plan = await resolveBlockPlan(raw);
  const { dates, totalCount, capped } = expandBlockDates(plan.days, plan.validFrom, plan.windowEnd);
  const conflicts = await blockConflicts(env.DB, plan);
  return {
    dates, totalCount, capped, openEnded: plan.openEnded,
    conflicts: conflicts.slice(0, 20).map(b => ({ id: b.id, date: b.booking_date, time: b.start_time })),
    conflictTotal: conflicts.length,
  };
}

/** Recurring availability block with pre-computed conflict list. */
export async function createRecurringBlock(env: CloudflareEnv, raw: unknown, now = Date.now()) {
  const plan = await resolveBlockPlan(raw);
  const { days, start, end, validFrom, validUntil, reason } = plan;
  const conflicts = await blockConflicts(env.DB, plan);
  if (conflicts.length) {
    throw new ApiError('block_series_conflict', 409, {
      bookings: conflicts.slice(0, 20).map(b => ({ id: b.id, date: b.booking_date, time: b.start_time })),
      total: conflicts.length,
    });
  }
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO availability_block_series(id,weekdays,start_time,end_time,valid_from,valid_until,reason,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id, JSON.stringify(days), start, end, validFrom, validUntil ?? null, reason, 'active', now, now),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability_block_series.created', id, 'owner', now),
    ]);
  } catch (error) {
    if (/BLOCK_SERIES_CONFLICT/.test(String(error))) throw new ApiError('block_series_conflict', 409, {});
    throw new ApiError('unavailable', 503);
  }
  return { id };
}

/** A date where a recurring block does not apply. Only ever frees time. */
export async function skipRecurringBlockDate(env: CloudflareEnv, seriesId: string, date: string, reason = '', now = Date.now()) {
  const series = await first<{ id: string }>(env.DB, `SELECT id FROM availability_block_series WHERE id = ? AND status = 'active'`, seriesId);
  if (!series) throw new ApiError('not_found', 404);
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO availability_block_exceptions(id,series_id,exception_date,action,reason,created_at)
        VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(), seriesId, date, 'skipped', reason.slice(0, 200), now),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability_block.skipped', seriesId, 'owner', now),
    ]);
  } catch { throw new ApiError('already_skipped', 409); }
  return { ok: true };
}

/** Retire a recurring block series. The row stays as history. */
export async function cancelRecurringBlock(env: CloudflareEnv, seriesId: string, now = Date.now()) {
  const result = await env.DB.batch([
    env.DB.prepare(`UPDATE availability_block_series SET status = 'cancelled',cancelled_at = ?,updated_at = ? WHERE id = ? AND status = 'active'`).bind(now, now, seriesId),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability_block_series.cancelled', seriesId, 'owner', now),
  ]);
  if (!(result[0].meta as unknown as { changes: number }).changes) throw new ApiError('not_found', 404);
  return { ok: true };
}

export type CalendarDay = { date: string };
export type CalendarRangeData = {
  from: string; to: string;
  bookings: {
    id: string; service_name: string; customer_name: string; customer_email: string; customer_phone: string | null;
    notes: string | null; booking_date: string; start_time: string; end_time: string;
    starts_at: number; ends_at: number; status: string;
    series_id: string | null; occurrence_index: number | null; group_id: string | null;
  }[];
  oneOffBlocks: { id: string; date: string; start_time: string; end_time: string; reason: string }[];
  blockInstances: { series_id: string; date: string; start_time: string; end_time: string; reason: string }[];
  availabilityExceptions: { id: string; date: string; kind: string; start_time: string | null; end_time: string | null; reason: string }[];
};

/**
 * Everything the admin calendar renders for a date range, expanded
 * server-side. The frontend performs no recurrence math of its own:
 * series occurrences are materialized booking rows, one-off blocks are
 * stored, and recurring block instances are expanded here with the same
 * weekday/skip semantics the triggers enforce.
 */
export async function calendarRange(db: D1Database, from: string, to: string): Promise<CalendarRangeData> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new ApiError('validation', 422);
  }
  // Bound the expansion work: week view needs 7 days, agenda at most a quarter.
  let span = 0;
  for (let d = from; d <= to; d = addLocalDays(d, 1)) {
    if (++span > 93) throw new ApiError('validation', 422);
  }
  const results = await db.batch([
    db.prepare(`SELECT b.id,s.name AS service_name,b.customer_name,b.customer_email,b.customer_phone,b.notes,
      b.booking_date,b.start_time,b.end_time,b.starts_at,b.ends_at,b.status,b.series_id,b.occurrence_index,b.group_id
      FROM bookings b JOIN services s ON s.id = b.service_id
      WHERE b.booking_date BETWEEN ? AND ? ORDER BY b.booking_date,b.start_time`).bind(from, to),
    db.prepare('SELECT id,date,start_time,end_time,reason FROM availability_blocks WHERE date BETWEEN ? AND ? ORDER BY date,start_time').bind(from, to),
    db.prepare(`SELECT id,weekdays,start_time,end_time,valid_from,valid_until,reason FROM availability_block_series
      WHERE status = 'active' AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?)`).bind(to, from),
    db.prepare('SELECT series_id,exception_date FROM availability_block_exceptions WHERE exception_date BETWEEN ? AND ?').bind(from, to),
    db.prepare('SELECT id,date,kind,start_time,end_time,reason FROM availability_exceptions WHERE date BETWEEN ? AND ? ORDER BY date').bind(from, to),
  ]);
  const series = results[2].results as unknown as {
    id: string; weekdays: string; start_time: string; end_time: string;
    valid_from: string; valid_until: string | null; reason: string;
  }[];
  const skipped = new Set((results[3].results as unknown as { series_id: string; exception_date: string }[])
    .map(e => `${e.series_id}:${e.exception_date}`));
  const blockInstances: CalendarRangeData['blockInstances'] = [];
  for (const s of series) {
    let days: number[];
    try { days = JSON.parse(s.weekdays) as number[]; } catch { continue; }
    const set = new Set(days);
    for (let date = from > s.valid_from ? from : s.valid_from;
      date <= to && (!s.valid_until || date <= s.valid_until);
      date = addLocalDays(date, 1)) {
      if (!set.has(weekday(date))) continue;
      if (skipped.has(`${s.id}:${date}`)) continue;
      blockInstances.push({ series_id: s.id, date, start_time: s.start_time, end_time: s.end_time, reason: s.reason });
    }
  }
  blockInstances.sort((a, b) => a.date === b.date ? (a.start_time < b.start_time ? -1 : 1) : (a.date < b.date ? -1 : 1));
  return {
    from, to,
    bookings: results[0].results as unknown as CalendarRangeData['bookings'],
    oneOffBlocks: results[1].results as unknown as CalendarRangeData['oneOffBlocks'],
    blockInstances,
    availabilityExceptions: results[4].results as unknown as CalendarRangeData['availabilityExceptions'],
  };
}

export const blockSeriesDetail = async (db: D1Database, seriesId: string, today: string) => {
  const series = await first(db, 'SELECT * FROM availability_block_series WHERE id = ?', seriesId);
  if (!series) throw new ApiError('not_found', 404);
  const skips = await query<{ exception_date: string }>(db,
    'SELECT exception_date FROM availability_block_exceptions WHERE series_id = ? AND exception_date >= ? ORDER BY exception_date', seriesId, today);
  return { series, upcomingSkips: skips.map(s => s.exception_date) };
};

export const seriesDetail = async (db: D1Database, seriesId: string) => {
  const series = await first(db, 'SELECT * FROM booking_series WHERE id = ?', seriesId);
  if (!series) throw new ApiError('not_found', 404);
  const occurrences = await query(db, `SELECT b.*,s.name AS service_name FROM bookings b
    JOIN services s ON s.id = b.service_id WHERE b.series_id = ? ORDER BY b.booking_date,b.start_time`, seriesId);
  const exceptions = await query(db, 'SELECT * FROM booking_series_exceptions WHERE series_id = ? ORDER BY exception_date', seriesId);
  return { series, occurrences, exceptions };
};
