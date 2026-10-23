import { Temporal } from '@js-temporal/polyfill';

export const TIMEZONE = 'Europe/Helsinki';
// Pure timezone conversions only: never cache availability or booking decisions.
// Bound memory across requests; a cold miss retains Temporal's reject semantics.
const instantCache = new Map<string, number>();
const helsinki = new Intl.DateTimeFormat('en-CA', {timeZone:TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
const offsetFormatter = new Intl.DateTimeFormat('en', {timeZone:TIMEZONE,hour:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
const dateOffsets = new Map<string, number[]>();
function offsetAt(instant: number) {
  const label = offsetFormatter.formatToParts(instant).find(p => p.type === 'timeZoneName')?.value ?? '';
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(label);
  return match ? (match[1] === '+' ? 1 : -1)*(Number(match[2])*60+Number(match[3]))*60_000 : NaN;
}
function parts(instant: number) {
  const values = Object.fromEntries(helsinki.formatToParts(instant).map(p => [p.type,p.value]));
  return {date:`${values.year}-${values.month}-${values.day}`,time:`${values.hour}:${values.minute}`,offset:values.timeZoneName};
}
function nativeInstant(date: string, time: string): number | undefined {
  // Keep Temporal as the canonical fallback for historical/far-future dates,
  // extended ISO syntax and sub-minute values. Booking uses modern HH:mm values.
  if (!/^(19[7-9]\d|20\d\d|2100)-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0,10) !== date) return;
  let offsets = dateOffsets.get(date);
  if (!offsets) {
    // Both sides of any Helsinki DST transition. Candidate instants are checked
    // against the runtime's IANA timezone data, never guessed with a fixed offset.
    offsets = [...new Set([-36,36].map(hours => offsetAt(wall+hours*3_600_000)))];
    if (offsets.some(n => !Number.isFinite(n))) return;
    if (dateOffsets.size >= 128) dateOffsets.delete(dateOffsets.keys().next().value!);
    dateOffsets.set(date,offsets);
  }
  // Helsinki has at most one offset transition in this 72-hour window in
  // the supported modern range. Equal bracketing offsets cover the full day;
  // transition days retain the candidate checks and reject semantics below.
  if(offsets.length===1)return wall-offsets[0];
  // UTC instant + its actual IANA offset must equal the requested wall clock.
  // Check the offset directly, avoiding formatting six date/time fields for
  // every candidate slot. This is the same full roundtrip equality check.
  const matches = offsets.filter(offset => offsetAt(wall-offset) === offset).map(offset => wall-offset);
  // No match = spring gap; two matches = repeated autumn hour. Both reject.
  if (matches.length !== 1) throw new RangeError('Nonexistent or ambiguous local time');
  return matches[0];
}
export function localInstant(date: string, time: string): number {
  const key = `${date}T${time}`;
  const existing = instantCache.get(key);
  if (existing !== undefined) return existing;
  // Reject both nonexistent spring times and ambiguous autumn times.
  const instant = nativeInstant(date,time) ?? Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(TIMEZONE, { disambiguation: 'reject' }).epochMilliseconds;
  if (instantCache.size >= 4096) instantCache.delete(instantCache.keys().next().value!);
  instantCache.set(key, instant);
  return instant;
}
export function localParts(instant: number) {
  // Preserve Temporal's accepted range/integer validation before native Intl.
  if (Number.isSafeInteger(instant) && instant >= 0 && instant <= 4_102_444_800_000) {
    const value = parts(instant);
    return {date:value.date,time:value.time};
  }
  const value = Temporal.Instant.fromEpochMilliseconds(instant).toZonedDateTimeISO(TIMEZONE);
  return {date:value.toPlainDate().toString(),time:value.toPlainTime().toString().slice(0,5)};
}
function modernDate(date:string){
  if(!/^(19[7-9]\d|20\d\d|2100)-\d{2}-\d{2}$/.test(date))return;
  const value=new Date(date+'T00:00:00Z');
  if(Number.isFinite(value.getTime())&&value.toISOString().slice(0,10)===date)return value;
}
export function addLocalDays(date: string, days: number) {
  const value=Number.isInteger(days)&&Math.abs(days)<=366?modernDate(date):undefined;
  if(value){value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);}
  return Temporal.PlainDate.from(date).add({ days }).toString();
}
export function weekday(date: string) {
  const value=modernDate(date);return value?(value.getUTCDay()||7):Temporal.PlainDate.from(date).dayOfWeek;
}
