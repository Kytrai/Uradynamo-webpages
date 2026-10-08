/**
 * Small, dependency-free helpers for wall-clock dates and times in a named
 * time zone. Dates are "YYYY-MM-DD" strings, times are minutes since midnight.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

export function isValidDateString(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/** "09:30" or "09:30:00" → 570 */
export function toMinutes(time: string): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Invalid time: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 570 → "09:30" */
export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO weekday: 1 = Monday … 7 = Sunday */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Wall-clock date and minutes for an instant in the given zone. */
export function zonedParts(instant: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** Converts a wall-clock time in `timeZone` to the corresponding UTC instant. */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  const asUtc = Date.parse(`${date}T${fromMinutes(minutes)}:00Z`);
  // Two passes handle DST transitions correctly for all real-world zones.
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const shown = Date.parse(`${p.date}T${fromMinutes(p.minutes)}:00Z`);
    guess += asUtc - shown;
  }
  return new Date(guess);
}

const weekdayFmt = new Intl.DateTimeFormat("fi-FI", { weekday: "long", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("fi-FI", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-10-12" → "maanantai 12.10.2026" */
export function formatDateFi(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${weekdayFmt.format(d)} ${longFmt.format(d)}`;
}

const WEEKDAYS_SHORT = ["ma", "ti", "ke", "to", "pe", "la", "su"];

/** "2026-10-15" → "to 15.10." (compact lists of several appointments) */
export function formatDayShortFi(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS_SHORT[isoWeekday(date) - 1]} ${d}.${m}.`;
}

/** "12:00" + 60 → "13:00" (wall clock; durations never cross midnight here) */
export function addMinutesToTime(time: string, minutes: number): string {
  return fromMinutes(toMinutes(time) + minutes);
}

/** "09:00" → "9.00" (Finnish convention) */
export function formatTimeFi(time: string): string {
  const minutes = toMinutes(time);
  return `${Math.floor(minutes / 60)}.${String(minutes % 60).padStart(2, "0")}`;
}
