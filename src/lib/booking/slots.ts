import { addDays, fromMinutes, isoWeekday, toMinutes } from "./time";

export type AvailabilityRule = {
  weekday: number;
  startTime: string;
  endTime: string;
  serviceId: string | null;
};

export type AvailabilityException = {
  date: string;
  startTime: string | null;
  endTime: string | null;
};

export type BusyPeriod = {
  date: string;
  startTime: string;
  endTime: string;
};

export type DayAvailability = {
  date: string;
  slots: string[];
};

export type AvailabilityInput = {
  serviceId: string;
  durationMinutes: number;
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  busy: BusyPeriod[];
  /** First date to consider (local). */
  fromDate: string;
  /** Number of days to compute, including fromDate. */
  days: number;
  /** Earliest allowed start (local wall clock). */
  earliest: { date: string; minutes: number };
  stepMinutes: number;
};

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
  aStart < bEnd && bStart < aEnd;

/**
 * Computes bookable start times per day. Pure function: all data comes in as
 * arguments so it is easy to test. The database exclusion constraint remains
 * the final guard against double bookings.
 */
export function computeAvailability(input: AvailabilityInput): DayAvailability[] {
  const { durationMinutes: duration, stepMinutes: step } = input;
  const result: DayAvailability[] = [];

  for (let i = 0; i < input.days; i++) {
    const date = addDays(input.fromDate, i);
    if (date < input.earliest.date) continue;

    const weekday = isoWeekday(date);
    const windows = input.rules
      .filter((r) => r.weekday === weekday && (r.serviceId === null || r.serviceId === input.serviceId))
      .map((r) => [toMinutes(r.startTime), toMinutes(r.endTime)] as const);
    if (windows.length === 0) continue;

    const dayExceptions = input.exceptions.filter((e) => e.date === date);
    if (dayExceptions.some((e) => e.startTime === null)) continue;

    const blocked = [
      ...dayExceptions.map((e) => [toMinutes(e.startTime!), toMinutes(e.endTime!)] as const),
      ...input.busy
        .filter((b) => b.date === date)
        .map((b) => [toMinutes(b.startTime), toMinutes(b.endTime)] as const),
    ];

    const minStart = date === input.earliest.date ? input.earliest.minutes : 0;
    const starts = new Set<number>();

    for (const [winStart, winEnd] of windows) {
      const first = Math.ceil(winStart / step) * step;
      for (let start = first; start + duration <= winEnd; start += step) {
        if (start < minStart) continue;
        const end = start + duration;
        if (blocked.some(([bs, be]) => overlaps(start, end, bs, be))) continue;
        starts.add(start);
      }
    }

    if (starts.size > 0) {
      result.push({ date, slots: [...starts].sort((a, b) => a - b).map(fromMinutes) });
    }
  }

  return result;
}
