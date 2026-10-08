"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AdminApiError, adminApi, setCsrfToken } from '@/lib/cloudflare/client';
import { PageHeader } from '@/components/admin/ui';
import { buttonClass } from '@/components/ui/ButtonLink';
import { addDaysISO, formatDayLong, formatDayShort, helsinkiToday, prefillFromContact, weekOf } from './calendarFi';
import type { CalendarData, CalendarService, CreatePrefill, SelectedEvent } from './types';
import { AgendaList, DayView, WeekView } from './views';
import { EventPanel } from './EventPanel';
import { CreateSheet } from './CreateSheet';

const btn = buttonClass('secondary', 'disabled:opacity-50');
const primaryBtn = buttonClass('primary', 'disabled:opacity-50');

type View = 'day' | 'week' | 'list';

function rangeFor(view: View, anchor: string, today: string): [string, string] {
  if (view === 'day') return [anchor, anchor];
  if (view === 'week') { const week = weekOf(anchor); return [week[0], week[6]]; }
  const start = anchor < today ? anchor : today;
  return [start, addDaysISO(start, 30)];
}

/**
 * Create-form handoff from the URL (?luo=varaus|esto[&pvm&klo][&yhteys=<id>]).
 * Only non-identifying values are read from the URL. Customer details are
 * never taken from it: a contact handoff passes just the opaque contact ID and
 * the details are fetched behind the admin session (see loadContactPrefill).
 */
function prefillFromParams(params: URLSearchParams): CreatePrefill | null {
  if (params.get('luo') !== 'varaus' && params.get('luo') !== 'esto') return null;
  const get = (k: string) => params.get(k) ?? undefined;
  const contactId = get('yhteys');
  return {
    type: params.get('luo') === 'esto' ? 'block' : 'booking',
    date: get('pvm'), time: get('klo'),
    contactId: contactId && /^[0-9a-f-]{36}$/i.test(contactId) ? contactId : undefined,
  };
}

type ContactDetails = { id: string; name: string; email: string; phone: string | null; message: string };

export function AdminCalendar() {
  const router = useRouter();
  const params = useSearchParams();
  const today = useMemo(() => helsinkiToday(), []);
  const [view, setView] = useState<View>('day');
  const [anchor, setAnchor] = useState(today);
  const [data, setData] = useState<CalendarData | null>(null);
  const [services, setServices] = useState<CalendarService[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<SelectedEvent | null>(null);
  // Contact-request handoff (?luo=varaus&nimi=…): prefill state initializes
  // from the URL; the effect below only clears the params afterwards.
  const [prefill, setPrefill] = useState<CreatePrefill | undefined>(() => prefillFromParams(params) ?? undefined);
  // A contact handoff opens the form only once the details have been fetched.
  const [creating, setCreating] = useState(() => { const p = prefillFromParams(params); return p !== null && !p.contactId; });
  const [contactToLoad] = useState(() => prefillFromParams(params)?.contactId);

  const [from, to] = rangeFor(view, anchor, today);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const session = await adminApi<{ csrf: string }>('/api/admin/session');
      setCsrfToken(session.csrf);
      const [range, svc] = await Promise.all([
        adminApi<CalendarData>(`/api/admin/calendar?from=${from}&to=${to}`),
        adminApi<{ services: CalendarService[] }>('/api/admin/services'),
      ]);
      setData(range);
      setServices(svc.services);
      // Success and error messages persist until the next action: clearing
      // them here would erase mutation feedback as soon as data reloads.
    } catch (e) {
      setStatus(e instanceof AdminApiError ? e.message : 'Tietojen lataus epäonnistui. Yritä uudelleen.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  // Initial load and reloads on range change (same pattern as CloudflareAdmin).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (prefillFromParams(params) !== null || params.size > 0) router.replace('/admin/kalenteri');
  }, [params, router]);

  useEffect(() => {
    if (!contactToLoad) return;
    let active = true;
    adminApi<{ contact: ContactDetails }>(`/api/admin/contacts/${encodeURIComponent(contactToLoad)}`)
      .then(({ contact }) => {
        if (!active) return;
        setPrefill(prefillFromContact(contact, today));
        setCreating(true);
      })
      .catch((e: unknown) => {
        if (active) setStatus(e instanceof AdminApiError && e.status === 404 ? 'Yhteydenottoa ei löytynyt.' : 'Yhteydenoton tietojen haku epäonnistui. Yritä uudelleen.');
      });
    return () => { active = false; };
  }, [contactToLoad, today]);

  const shift = (days: number) => setAnchor(a => addDaysISO(a, days));
  const title = view === 'day' ? formatDayLong(anchor)
    : view === 'week' ? `${formatDayShort(from)} – ${formatDayShort(to)}` : 'Tulevat 30 päivää';

  function openReplace(p: CreatePrefill) {
    setSelected(null);
    setPrefill(p);
    setCreating(true);
  }

  return (
    <div>
      <PageHeader
        title="Kalenteri"
        lead="Varaukset, sarjat ja estot yhdessä näkymässä. Valitse merkintä nähdäksesi tiedot ja toiminnot."
        actions={
          <button type="button" className={primaryBtn + ' min-h-12 px-6 text-base'} onClick={() => { setPrefill(undefined); setCreating(true); }}>
            Luo aika
          </button>
        }
      />
      {status && <p role="status" className="mb-4 rounded-xl bg-paper-deep p-4">{status}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Näkymä">
        {([['day', 'Päivä'], ['week', 'Viikko'], ['list', 'Lista']] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className={`min-h-11 rounded-full border px-5 font-medium ${view === value ? 'border-pine bg-pine text-paper' : 'border-line'}`}
          >{label}</button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} aria-label={view === 'day' ? 'Edellinen päivä' : view === 'week' ? 'Edellinen viikko' : 'Edelliset 30 päivää'} onClick={() => shift(view === 'day' ? -1 : view === 'week' ? -7 : -30)}>←</button>
        <button type="button" className={btn} onClick={() => setAnchor(today)}>Tänään</button>
        <button type="button" className={btn} aria-label={view === 'day' ? 'Seuraava päivä' : view === 'week' ? 'Seuraava viikko' : 'Seuraavat 30 päivää'} onClick={() => shift(view === 'day' ? 1 : view === 'week' ? 7 : 30)}>→</button>
        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm">
          Siirry päivään
          <input
            type="date"
            aria-label="Siirry päivään"
            value={anchor}
            onChange={e => { if (e.target.value) setAnchor(e.target.value); }}
            className="bg-transparent text-[1rem]"
          />
        </label>
        <h2 className="ml-1 w-full text-lg font-semibold sm:w-auto" aria-live="polite">{title}</h2>
      </div>

      {loading && !data && <p role="status">Ladataan kalenteria…</p>}
      {data && view === 'day' && <DayView data={data} date={from} today={today} onSelect={setSelected} />}
      {data && view === 'week' && <WeekView data={data} days={weekOf(anchor)} today={today} onSelect={setSelected} />}
      {data && view === 'list' && (
        <AgendaList
          data={data}
          days={Array.from({ length: 31 }, (_, i) => addDaysISO(data.from, i)).filter(d => d <= data.to)}
          today={today}
          onSelect={setSelected}
        />
      )}

      {selected && (
        <EventPanel
          event={selected}
          onChanged={message => { setStatus(message); void refresh(); }}
          onReplace={openReplace}
          onClose={() => setSelected(null)}
        />
      )}
      {creating && (
        <CreateSheet
          services={services}
          prefill={prefill}
          onCreated={message => { setStatus(message); void refresh(); }}
          onClose={() => { setCreating(false); setPrefill(undefined); }}
        />
      )}
    </div>
  );
}
