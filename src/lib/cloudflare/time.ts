import { Temporal } from '@js-temporal/polyfill';

export const TIMEZONE = 'Europe/Helsinki';
export function localInstant(date: string, time: string): number {
  // Reject both nonexistent spring times and ambiguous autumn times.
  const value = Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(TIMEZONE, { disambiguation: 'reject' });
  return value.epochMilliseconds;
}
export function localParts(instant: number) {
  const value = Temporal.Instant.fromEpochMilliseconds(instant).toZonedDateTimeISO(TIMEZONE);
  return { date: value.toPlainDate().toString(), time: value.toPlainTime().toString().slice(0, 5) };
}
export function addLocalDays(date: string, days: number) {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}
export function weekday(date: string) { return Temporal.PlainDate.from(date).dayOfWeek; }
