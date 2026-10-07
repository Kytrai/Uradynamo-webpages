import { describe, expect, it } from 'vitest';
import {
  addDaysISO, conflictReasonLabel, formatDayLong, formatDayShort, formatTimeDot,
  helsinkiToday, isoWeekdayOf, nextDateForWeekday, suggestFromMessage, summarizeRecurrence, weekOf,
} from '@/components/admin/calendar/calendarFi';

describe('Finnish calendar helpers', () => {
  it('computes ISO weekdays and date math', () => {
    expect(isoWeekdayOf('2026-10-15')).toBe(4);
    expect(isoWeekdayOf('2026-10-18')).toBe(7);
    expect(addDaysISO('2026-10-15', 7)).toBe('2026-10-22');
    expect(weekOf('2026-10-15')).toEqual([
      '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18',
    ]);
  });
  it('formats dates and times in Finnish convention', () => {
    expect(formatDayShort('2026-10-15')).toBe('to 15.10.');
    expect(formatDayLong('2026-10-15')).toBe('torstai 15.10.2026');
    expect(formatTimeDot('12:00')).toBe('12.00');
  });
  it('derives Helsinki today from an instant', () => {
    // 2026-10-06T21:30:00Z is already Oct 7 in Helsinki (UTC+3).
    expect(helsinkiToday(Date.parse('2026-10-06T21:30:00Z'))).toBe('2026-10-07');
    expect(helsinkiToday(Date.parse('2026-10-06T06:00:00Z'))).toBe('2026-10-06');
  });
  it('summarizes recurrence choices without technical terms', () => {
    expect(summarizeRecurrence({ kind: 'none' })).toBe('Ei toistu');
    expect(summarizeRecurrence({ kind: 'weekly' })).toBe('Joka viikko');
    expect(summarizeRecurrence({ kind: 'everyTwoWeeks' })).toBe('Joka toinen viikko');
    expect(summarizeRecurrence({ kind: 'custom', intervalWeeks: 2, weekdays: [1, 3] }))
      .toBe('Joka 2. viikko · maanantai, keskiviikko');
    const text = summarizeRecurrence({ kind: 'custom', intervalWeeks: 1, weekdays: [4] });
    expect(text).not.toMatch(/RRULE|rrule|BYDAY/i);
  });
  it('labels every backend conflict reason in Finnish', () => {
    for (const reason of ['slot_taken', 'blocked', 'closed', 'not_open', 'slot_not_open',
      'beyond_horizon', 'past', 'too_soon', 'invalid_time', 'duplicate_slot', 'overlap_in_request', 'something_new']) {
      const label = conflictReasonLabel(reason);
      expect(label.title.length).toBeGreaterThan(0);
      expect(label.hint.length).toBeGreaterThan(0);
    }
    expect(conflictReasonLabel('slot_taken').title).toBe('On jo varattu');
    expect(conflictReasonLabel('blocked').title).toBe('On estetty');
    expect(conflictReasonLabel('beyond_horizon').hint.toLowerCase()).toContain('varaushorisontti');
  });
  it('suggests weekday+time from plain phrases, never booking anything', () => {
    expect(suggestFromMessage('Haluaisin torstaisin klo 12')).toEqual({ weekday: 4, time: '12:00' });
    expect(suggestFromMessage('Maanantaina klo 9.30 sopisi')).toEqual({ weekday: 1, time: '09:30' });
    expect(suggestFromMessage('Kiitos yhteydenotosta')).toBeNull();
    expect(suggestFromMessage('torstaina tavataan')).toBeNull(); // no time, no suggestion
    expect(nextDateForWeekday('2026-10-15', 4)).toBe('2026-10-22'); // strictly after
    expect(nextDateForWeekday('2026-10-14', 4)).toBe('2026-10-15');
  });
});
