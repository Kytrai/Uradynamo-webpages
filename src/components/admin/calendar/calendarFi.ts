/**
 * Pure Finnish presentation helpers for the admin calendar.
 * No recurrence math here: occurrence lists always come from the backend
 * preview endpoints. Only echoing the admin's own selections and formatting.
 */

import type { CreatePrefill } from './types';

export const WEEKDAYS_LONG = ['Maanantai', 'Tiistai', 'Keskiviikko', 'Torstai', 'Perjantai', 'Lauantai', 'Sunnuntai'];
export const WEEKDAYS_SHORT = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];

/** "2026-10-15" → 4 (ISO, 1 = Monday … 7 = Sunday), pure UTC date math. */
export function isoWeekdayOf(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDaysISO(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Mondays-first week containing `date`. */
export function weekOf(date: string): string[] {
  const monday = addDaysISO(date, -(isoWeekdayOf(date) - 1));
  return Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
}

/** Helsinki wall-clock date, so "today" matches the booking backend. */
export function helsinkiToday(now = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(now));
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** "2026-10-15" → "to 15.10." */
export function formatDayShort(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS_SHORT[isoWeekdayOf(date) - 1]} ${d}.${m}.`;
}

/** "2026-10-15" → "torstai 15.10.2026" */
export function formatDayLong(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS_LONG[isoWeekdayOf(date) - 1].toLowerCase()} ${d}.${m}.${y}`;
}

/** "12:00" → "12.00" (Finnish convention). */
export function formatTimeDot(time: string): string {
  return time.slice(0, 5).replace(':', '.');
}

/** "12:00" → minutes since midnight. */
export function timeToMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export type RecurrenceChoice =
  | { kind: 'none' }
  | { kind: 'weekly' }
  | { kind: 'everyTwoWeeks' }
  | { kind: 'custom'; intervalWeeks: number; weekdays: number[] };

/** One-line summary echoing the admin's own recurrence selection. */
export function summarizeRecurrence(choice: RecurrenceChoice): string {
  if (choice.kind === 'none') return 'Ei toistu';
  if (choice.kind === 'weekly') return 'Joka viikko';
  if (choice.kind === 'everyTwoWeeks') return 'Joka toinen viikko';
  const days = [...choice.weekdays].sort((a, b) => a - b).map(d => WEEKDAYS_LONG[d - 1].toLowerCase()).join(', ');
  const every = choice.intervalWeeks === 1 ? 'Joka viikko' : `Joka ${choice.intervalWeeks}. viikko`;
  return days ? `${every} · ${days}` : every;
}

export type ConflictReason = { title: string; hint: string };

/** Every backend conflict reason in plain Finnish. Never silently skipped. */
export function conflictReasonLabel(reason: string): ConflictReason {
  switch (reason) {
    case 'slot_taken': return { title: 'On jo varattu', hint: 'Tällä ajalla on toinen varaus.' };
    case 'blocked': return { title: 'On estetty', hint: 'Aika on merkitty varatuksi (esto).' };
    case 'closed': return { title: 'Suljettu', hint: 'Päivä tai aika on suljettu poikkeuksella.' };
    case 'holiday': return { title: 'Juhlapyhä', hint: 'Päivä on poissuljettu juhlapyhien asetuksissa.' };
    case 'not_open': return { title: 'Aukioloaikojen ulkopuolella', hint: 'Aika ei mahdu aukioloaikoihin.' };
    case 'slot_not_open': return { title: 'Ei vapaa', hint: 'Aika ei ole varattavissa.' };
    case 'beyond_horizon': return { title: 'Varaushorisontin ulkopuolella', hint: 'Aika on liian kaukana. Pidennä varaushorisonttia asetuksista.' };
    case 'past': return { title: 'Menneisyydessä', hint: 'Menneeseen aikaan ei voi varata.' };
    case 'too_soon': return { title: 'Liian pian', hint: 'Vähimmäisennakko ei täyty.' };
    case 'invalid_time': return { title: 'Kellonaika ei kelpaa', hint: 'Aika osuu kesäajan siirtymään.' };
    case 'duplicate_slot': return { title: 'Kaksi kertaa listassa', hint: 'Sama aika on valittu kahdesti.' };
    case 'overlap_in_request': return { title: 'Päällekkäin keskenään', hint: 'Valitut ajat menevät päällekkäin.' };
    default: return { title: 'Ei vapaa', hint: 'Aika ei ole varattavissa.' };
  }
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/maanantai/i, 1], [/tiistai/i, 2], [/keskiviikko/i, 3], [/torstai/i, 4],
  [/perjantai/i, 5], [/lauantai/i, 6], [/sunnuntai/i, 7],
];

/**
 * Trivial, dependency-free suggestion parser for contact messages
 * (e.g. "torstaisin klo 12"). Returns a suggestion only; the admin always
 * confirms. Never books anything automatically.
 */
export function suggestFromMessage(message: string): { weekday: number; time: string } | null {
  const day = WEEKDAY_WORDS.find(([re]) => re.test(message))?.[1];
  const clock = /klo\s*(\d{1,2})(?:[.:](\d{2}))?/i.exec(message);
  if (!day || !clock) return null;
  const h = Number(clock[1]), m = clock[2] ? Number(clock[2]) : 0;
  if (h > 23 || m > 59) return null;
  return { weekday: day, time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

/** Next date (strictly after `from`) falling on ISO `weekday`. */
/**
 * Contact → booking handoff link. Only the opaque contact-request ID goes into
 * the URL: names, emails, phones and message text never do (URLs end up in
 * logs, browser history and referrers). The calendar fetches the details.
 */
export function contactBookingHref(contactId: string): string {
  return `/admin/kalenteri?${new URLSearchParams({ luo: 'varaus', yhteys: contactId }).toString()}`;
}

/** Booking-form prefill built in memory from the server-fetched contact. */
export function prefillFromContact(
  c: { id: string; name: string; email: string; phone: string | null; message: string }, today: string,
): CreatePrefill {
  const suggestion = suggestFromMessage(c.message);
  return {
    type: 'booking', name: c.name, email: c.email, phone: c.phone ?? undefined,
    contactId: c.id, contactName: c.name,
    ...(suggestion ? { date: nextDateForWeekday(today, suggestion.weekday), time: suggestion.time } : {}),
  };
}

export function nextDateForWeekday(from: string, weekday: number): string {
  let date = addDaysISO(from, 1);
  while (isoWeekdayOf(date) !== weekday) date = addDaysISO(date, 1);
  return date;
}
