/**
 * Finnish public holidays and commonly observed non-working days.
 *
 * Holiday dates are plain calendar dates (Europe/Helsinki wall dates). Movable
 * holidays are always calculated for the requested year — never hardcoded —
 * so the same rules work for every year, including year boundaries.
 *
 * The database stores only the rule of each exclusion (fixed month/day, an
 * offset from Easter, a Midsummer/All Saints rule, or a custom date). This
 * module turns those rules into concrete dates and answers "is this date
 * excluded?" for availability and booking validation.
 */

export type HolidayRule = 'fixed' | 'easter' | 'midsummer-eve' | 'midsummer-day' | 'all-saints' | 'custom';

/** One persisted exclusion rule (`holiday_exclusions` row). */
export type HolidayRow = {
  id: string;
  holiday_key: string | null;
  name: string;
  rule: HolidayRule;
  month: number | null;
  day: number | null;
  offset_days: number | null;
  date: string | null;
  recurring: number;
  enabled: number;
  builtin: number;
};

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const pad = (value: number) => String(value).padStart(2, '0');

/** "2026-04-05" for year/month/day; calendar arithmetic only, no timezone instants. */
export function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

export function addIsoDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Rejects impossible month/day combinations (for example 31 February). */
function calendarDate(year: number, month: number, day: number): string | null {
  const value = isoDate(year, month, day);
  return addIsoDays(value, 0) === value ? value : null;
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** First Saturday on or after the given date (Finnish Midsummer/All Saints rule). */
function firstSaturdayOnOrAfter(year: number, month: number, day: number): string {
  const start = isoDate(year, month, day);
  return addIsoDays(start, (6 - isoWeekday(start) + 7) % 7);
}

/**
 * Gregorian Easter Sunday (anonymous/Meeus–Jones–Butcher algorithm).
 * Valid for every Gregorian year; no per-year table is stored.
 */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDate(year, month, day);
}

/** The concrete date a rule resolves to in `year`, or null for a one-off past/future date. */
export function resolveHolidayDate(holiday: HolidayRow, year: number): string | null {
  switch (holiday.rule) {
    case 'fixed':
      return holiday.month && holiday.day ? calendarDate(year, holiday.month, holiday.day) : null;
    case 'easter':
      return holiday.offset_days === null ? null : addIsoDays(easterSunday(year), holiday.offset_days);
    case 'midsummer-eve':
      // Friday before Midsummer Day (Midsummer Day is the Saturday 20.–26.6.).
      return addIsoDays(firstSaturdayOnOrAfter(year, 6, 20), -1);
    case 'midsummer-day':
      return firstSaturdayOnOrAfter(year, 6, 20);
    case 'all-saints':
      // Saturday between 31.10. and 6.11.
      return firstSaturdayOnOrAfter(year, 10, 31);
    case 'custom':
      if (holiday.recurring) {
        return holiday.month && holiday.day ? calendarDate(year, holiday.month, holiday.day) : null;
      }
      return holiday.date;
    default:
      return null;
  }
}

/** The enabled exclusion that applies to `date`, if any. */
export function holidayOnDate(holidays: HolidayRow[], date: string): HolidayRow | null {
  if (!DATE_RE.test(date)) return null;
  const year = Number(date.slice(0, 4));
  for (const holiday of holidays) {
    if (!holiday.enabled) continue;
    if (resolveHolidayDate(holiday, year) === date) return holiday;
  }
  return null;
}

/** Next occurrence on/after `fromDate` (for the admin list); name/date is always visible. */
export function nextHolidayDate(holiday: HolidayRow, fromDate: string): string | null {
  if (holiday.rule === 'custom' && !holiday.recurring) return holiday.date;
  const startYear = Number(fromDate.slice(0, 4));
  for (let year = startYear; year <= startYear + 8; year++) {
    const date = resolveHolidayDate(holiday, year);
    if (date && date >= fromDate) return date;
  }
  return null;
}

/** True when an annual rule already occupies this month/day (used to reject duplicates). */
export function annualRuleMatches(holiday: HolidayRow, month: number, day: number): boolean {
  if (holiday.rule === 'fixed') return holiday.month === month && holiday.day === day;
  if (holiday.rule === 'custom' && holiday.recurring) return holiday.month === month && holiday.day === day;
  return false;
}
