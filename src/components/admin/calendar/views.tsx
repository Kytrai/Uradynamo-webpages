"use client";

import { Badge } from '@/components/admin/ui';
import { formatDayLong, formatDayShort, formatTimeDot, timeToMinutes } from './calendarFi';
import type { CalendarData, SelectedEvent } from './types';

const GRID_START = 7 * 60, GRID_END = 20 * 60, HOUR_PX = 56;

export type FlatEvent =
  | { key: string; date: string; start: string; end: string; label: string; sub: string; tone: 'booking' | 'series' | 'cancelled' | 'block'; selected: SelectedEvent };

function eventsForDate(data: CalendarData, date: string): FlatEvent[] {
  const out: FlatEvent[] = [];
  for (const b of data.bookings) {
    if (b.booking_date !== date) continue;
    const cancelled = b.status === 'cancelled';
    out.push({
      key: `b:${b.id}`, date, start: b.start_time, end: b.end_time,
      label: `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)} ${b.service_name}`,
      sub: cancelled ? `Peruttu · ${b.customer_name}` : `${b.customer_name}${b.series_id ? ' · Sarja' : ''}`,
      tone: cancelled ? 'cancelled' : b.series_id ? 'series' : 'booking',
      selected: { kind: 'booking', booking: b },
    });
  }
  for (const b of data.oneOffBlocks) {
    if (b.date !== date) continue;
    out.push({
      key: `o:${b.id}`, date, start: b.start_time, end: b.end_time,
      label: `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)} Estetty`,
      sub: b.reason || 'Esto', tone: 'block', selected: { kind: 'oneOffBlock', block: b },
    });
  }
  for (const b of data.blockInstances) {
    if (b.date !== date) continue;
    out.push({
      key: `r:${b.series_id}:${b.date}:${b.start_time}`, date, start: b.start_time, end: b.end_time,
      label: `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)} Estetty`,
      sub: `${b.reason || 'Toistuva esto'} · Sarja`, tone: 'block', selected: { kind: 'blockInstance', instance: b },
    });
  }
  const closed = data.availabilityExceptions.some(e => e.date === date && e.kind === 'closed' && !e.start_time);
  if (closed) {
    out.push({
      key: `c:${date}`, date, start: '00:00', end: '00:00', label: 'Suljettu koko päivä',
      sub: 'Poikkeus', tone: 'cancelled',
      selected: { kind: 'oneOffBlock', block: { id: '', date, start_time: '', end_time: '', reason: '' } },
    });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}

const toneClass: Record<FlatEvent['tone'], string> = {
  booking: 'border-pine bg-pine-soft text-ink',
  series: 'border-pine-deep bg-pine-soft text-ink',
  cancelled: 'border-line bg-paper-deep text-ink-soft line-through',
  block: 'border-amber-700/40 bg-amber-100 text-ink',
};

function EventButton({ event, onSelect }: { event: FlatEvent; onSelect: (e: SelectedEvent) => void }) {
  if (event.key.startsWith('c:')) {
    return <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm text-ink-soft">{event.label} · {event.sub}</p>;
  }
  return (
    <button
      type="button"
      onClick={() => onSelect(event.selected)}
      aria-label={`${event.label}, ${event.sub}`}
      className={`block w-full rounded-xl border-l-4 px-3 py-2 text-left text-sm ${toneClass[event.tone]} min-h-11`}
    >
      <span className="block font-semibold">{event.label}</span>
      <span className="block text-[0.8rem] opacity-80">{event.sub}</span>
    </button>
  );
}

/** Day view: time grid on all sizes (single column, never squeezed). */
export function DayView({ data, date, today, onSelect }: {
  data: CalendarData; date: string; today: string; onSelect: (e: SelectedEvent) => void;
}) {
  const events = eventsForDate(data, date).filter(e => !e.key.startsWith('c:'));
  const closed = eventsForDate(data, date).find(e => e.key.startsWith('c:'));
  const hours = Array.from({ length: (GRID_END - GRID_START) / 60 }, (_, i) => GRID_START / 60 + i);
  return (
    <section aria-label={`Päivä ${formatDayLong(date)}`}>
      <h3 className="mb-3 text-lg font-semibold">
        {formatDayLong(date)}
        {date === today && <span className="ml-2"><Badge tone="green">Tänään</Badge></span>}
      </h3>
      {closed && <p className="mb-3 rounded-xl bg-paper-deep px-3 py-2 text-sm text-ink-soft">Suljettu koko päivä · Poikkeus</p>}
      {events.length === 0 && !closed && <p className="rounded-xl bg-paper-deep px-3 py-3 text-sm text-ink-soft">Ei merkintöjä tälle päivälle.</p>}
      <div className="relative">
        {hours.map(h => (
          <div key={h} className="flex gap-3 border-t border-line" style={{ height: HOUR_PX }}>
            <span className="w-10 shrink-0 -translate-y-2 pt-0 text-xs text-ink-soft">{h}.00</span>
            <span className="flex-1" />
          </div>
        ))}
        <div className="absolute inset-0 ml-13">
          {events.map(e => {
            const top = ((timeToMinutes(e.start) - GRID_START) / 60) * HOUR_PX;
            const height = Math.max((((timeToMinutes(e.end) - timeToMinutes(e.start)) / 60) * HOUR_PX) - 4, 44);
            if (timeToMinutes(e.start) < GRID_START || timeToMinutes(e.end) > GRID_END + 60) return null;
            return <div key={e.key} className="absolute inset-x-1" style={{ top: Math.max(top, 0), height }}><EventButton event={e} onSelect={onSelect} /></div>;
          })}
        </div>
      </div>
    </section>
  );
}

/** Week view: true 7-column grid on desktop, stacked day sections on mobile. */
export function WeekView({ data, days, today, onSelect }: {
  data: CalendarData; days: string[]; today: string; onSelect: (e: SelectedEvent) => void;
}) {
  return (
    <div>
      {/* Desktop grid */}
      <div className="hidden gap-2 md:grid md:grid-cols-7" role="list" aria-label="Viikkonäkymä">
        {days.map(d => (
          <div key={d} role="listitem" className={`min-w-0 rounded-2xl border p-2 ${d === today ? 'border-pine bg-pine-soft/40' : 'border-line'}`}>
            <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-ink-soft">
              {formatDayShort(d)}{d === today && ' · tänään'}
            </p>
            <div className="space-y-2">
              {eventsForDate(data, d).map(e => e.key.startsWith('c:')
                ? <p key={e.key} className="rounded-lg bg-paper-deep px-2 py-1 text-xs text-ink-soft">Suljettu</p>
                : <EventButton key={e.key} event={e} onSelect={onSelect} />)}
              {eventsForDate(data, d).length === 0 && <p className="px-1 py-2 text-xs text-ink-soft">–</p>}
            </div>
          </div>
        ))}
      </div>
      {/* Mobile: stacked days, never a squeezed grid */}
      <div className="space-y-4 md:hidden">
        {days.map(d => {
          const events = eventsForDate(data, d);
          return (
            <section key={d} aria-label={formatDayLong(d)} className={`rounded-2xl border p-3 ${d === today ? 'border-pine' : 'border-line'}`}>
              <h3 className="mb-2 text-base font-semibold">
                {formatDayShort(d)}{d === today && <span className="ml-2"><Badge tone="green">Tänään</Badge></span>}
              </h3>
              {events.length === 0 && <p className="text-sm text-ink-soft">Ei merkintöjä.</p>}
              <ul className="space-y-2">
                {events.map(e => (
                  <li key={e.key}>
                    {e.key.startsWith('c:')
                      ? <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm text-ink-soft">Suljettu koko päivä</p>
                      : <EventButton event={e} onSelect={onSelect} />}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Agenda list: everything incl. cancelled, grouped by day. */
export function AgendaList({ data, days, today, onSelect }: {
  data: CalendarData; days: string[]; today: string; onSelect: (e: SelectedEvent) => void;
}) {
  return (
    <div className="space-y-4">
      {days.map(d => {
        const events = eventsForDate(data, d);
        if (!events.length) return null;
        return (
          <section key={d} aria-label={formatDayLong(d)}>
            <h3 className="mb-2 text-base font-semibold">
              {formatDayLong(d)}{d === today && <span className="ml-2"><Badge tone="green">Tänään</Badge></span>}
            </h3>
            <ul className="space-y-2">
              {events.map(e => (
                <li key={e.key} className="flex items-center gap-3">
                  <span className="w-14 shrink-0 text-sm text-ink-soft">{e.key.startsWith('c:') ? '–' : formatTimeDot(e.start)}</span>
                  <span className="min-w-0 flex-1">
                    {e.key.startsWith('c:')
                      ? <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm text-ink-soft">Suljettu koko päivä · Poikkeus</p>
                      : <EventButton event={e} onSelect={onSelect} />}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
