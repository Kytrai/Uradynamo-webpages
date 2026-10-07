"use client";

import { cloneElement, useMemo, useRef, useState, type ReactElement } from 'react';
import { AdminApiError, adminApi } from '@/lib/cloudflare/client';
import { inputClass, labelClass } from '@/components/admin/ui';
import { buttonClass } from '@/components/ui/ButtonLink';
import { Dialog } from './Dialog';
import {
  WEEKDAYS_LONG, WEEKDAYS_SHORT, conflictReasonLabel, formatDayLong, formatDayShort,
  formatTimeDot, helsinkiToday, isoWeekdayOf, summarizeRecurrence, timeToMinutes, type RecurrenceChoice,
} from './calendarFi';
import type { CalendarService, CreatePrefill } from './types';

const btn = buttonClass('secondary', 'disabled:opacity-50');
const primaryBtn = buttonClass('primary', 'disabled:opacity-50');

type Conflict = { date: string; time: string; reason: string };
type Preview = { occurrences: { date: string; startTime: string; endTime: string }[]; occurrenceCount: number; conflicts: Conflict[]; tooMany: boolean };

const BLOCK_REASONS = ['Lounas', 'Opetus', 'Tapaaminen', 'Loma', 'Yksityinen'];

let fieldSeq = 0;
function Field({ label, error, children }: { label: string; error?: string; children: ReactElement<{ id?: string }> }) {
  const [id] = useState(() => `cal-field-${++fieldSeq}`);
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {cloneElement(children, { id })}
      {error && <p role="alert" className="mt-1 text-sm text-[#b3261e]">{error}</p>}
    </div>
  );
}

function endFor(serviceSlug: string, time: string, services: CalendarService[]): string {
  const service = services.find(s => s.slug === serviceSlug);
  if (!service || time.length < 5) return '';
  const end = timeToMinutes(time.slice(0, 5)) + service.duration_minutes;
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

export function CreateSheet({ services, prefill, onCreated, onClose }: {
  services: CalendarService[]; prefill?: CreatePrefill; onCreated: (message: string) => void; onClose: () => void;
}) {
  const today = useMemo(() => helsinkiToday(), []);
  const keyRef = useRef(crypto.randomUUID());
  const [step, setStep] = useState<'type' | 'details' | 'recurrence' | 'preview' | 'confirm' | 'done'>(prefill?.type ? 'details' : 'type');
  const [kind, setKind] = useState<'booking' | 'block'>(prefill?.type ?? 'booking');
  // Booking fields
  const [name, setName] = useState(prefill?.name ?? '');
  const [email, setEmail] = useState(prefill?.email ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [service, setService] = useState(services.find(s => s.active)?.slug ?? '');
  // Services may arrive after the sheet opens; fall back to the first active one.
  const activeServiceSlug = services.find(s => s.active)?.slug ?? '';
  const effectiveService = service || activeServiceSlug;
  const [date, setDate] = useState(prefill?.date ?? today);
  const [time, setTime] = useState(prefill?.time ?? '12:00');
  // Block fields
  const [blockStart, setBlockStart] = useState(prefill?.time ?? '12:00');
  const [blockEnd, setBlockEnd] = useState('13:00');
  const [reason, setReason] = useState('');
  // Recurrence
  const [recurrence, setRecurrence] = useState<'none' | 'weekly' | 'everyTwoWeeks' | 'custom'>('none');
  const [intervalWeeks, setIntervalWeeks] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [ending, setEnding] = useState<'date' | 'count' | 'never'>('date');
  const [endDate, setEndDate] = useState('');
  const [count, setCount] = useState(10);
  const [formError, setFormError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewStale, setPreviewStale] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createdCount, setCreatedCount] = useState(0);

  const choice: RecurrenceChoice = recurrence === 'none' ? { kind: 'none' }
    : recurrence === 'weekly' ? { kind: 'weekly' }
    : recurrence === 'everyTwoWeeks' ? { kind: 'everyTwoWeeks' }
    : { kind: 'custom', intervalWeeks, weekdays };
  const repeating = recurrence !== 'none';
  const effectiveWeekdays = recurrence === 'weekly' || recurrence === 'everyTwoWeeks' ? [isoWeekdayOf(date)] : weekdays;
  const effectiveInterval = recurrence === 'weekly' ? 1 : recurrence === 'everyTwoWeeks' ? 2 : intervalWeeks;

  function validateDetails(): boolean {
    if (kind === 'booking') {
      if (name.trim().length < 2) { setFormError('Kirjoita asiakkaan nimi.'); return false; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setFormError('Tarkista sähköpostiosoite.'); return false; }
      if (!effectiveService) { setFormError('Valitse palvelu.'); return false; }
      if (!date) { setFormError('Valitse päivä.'); return false; }
      if (time.length < 5) { setFormError('Valitse kellonaika.'); return false; }
    } else {
      if (!date) { setFormError('Valitse päivä.'); return false; }
      if (blockStart.length < 5 || blockEnd.length < 5 || blockEnd <= blockStart) { setFormError('Tarkista eston alkamis- ja päättymisaika.'); return false; }
    }
    setFormError('');
    return true;
  }

  function validateRecurrence(): boolean {
    if (!repeating) { setFormError(''); return true; }
    if (recurrence === 'custom') {
      if (intervalWeeks < 1 || intervalWeeks > 12) { setFormError('Toistovälin on oltava 1–12 viikkoa.'); return false; }
      if (!weekdays.length) { setFormError('Valitse vähintään yksi viikonpäivä.'); return false; }
    }
    if (kind === 'block' && ending === 'never') { setFormError(''); return true; }
    if (ending === 'date') {
      if (!endDate || endDate < date) { setFormError('Valitse päättymispäivä, joka ei ole ennen alkamispäivää.'); return false; }
    } else if (ending === 'count') {
      if (count < 2 || count > 40) { setFormError('Kertojen määrän on oltava 2–40.'); return false; }
    }
    setFormError('');
    return true;
  }

  function seriesBody() {
    const base = {
      startDate: date, time: time.slice(0, 5), intervalWeeks: effectiveInterval, weekdays: effectiveWeekdays,
      ...(ending === 'date' ? { endDate } : { occurrences: count }),
    };
    return kind === 'booking'
      ? { service: effectiveService, name: name.trim(), email: email.trim().toLowerCase(), phone: phone.trim() || undefined, ...base }
      : null;
  }

  async function loadPreview() {
    setBusy(true); setFormError(''); setPreviewStale(false);
    try {
      if (kind === 'booking') {
        setPreview(await adminApi<Preview>('/api/admin/booking-series/preview', seriesBody()));
      } else if (ending === 'never') {
        const plan = { weekdays: effectiveWeekdays, start: blockStart.slice(0, 5), end: blockEnd.slice(0, 5), validFrom: date, reason };
        setPreview(await adminApi<{ dates: string[]; totalCount: number; capped: boolean; openEnded: boolean; conflicts: { date: string; time: string }[]; conflictTotal: number }>(
          '/api/admin/availability-block-series/preview', plan).then(p => ({
          occurrences: p.dates.map(d => ({ date: d, startTime: plan.start, endTime: plan.end })),
          occurrenceCount: p.totalCount, conflicts: p.conflicts.map(c => ({ ...c, reason: 'slot_taken' as string })), tooMany: false,
        })));
      } else {
        const plan = {
          weekdays: effectiveWeekdays, start: blockStart.slice(0, 5), end: blockEnd.slice(0, 5), validFrom: date,
          ...(ending === 'date' ? { validUntil: endDate } : {}), reason,
        };
        setPreview(await adminApi<{ dates: string[]; totalCount: number; capped: boolean; openEnded: boolean; conflicts: { date: string; time: string }[]; conflictTotal: number }>(
          '/api/admin/availability-block-series/preview', plan).then(p => {
          // Count-based ending takes the first N dates of the same chronological
          // list the backend returns; conflicts outside that range don't apply.
          const take = ending === 'count' ? Math.min(count, p.totalCount) : p.totalCount;
          const chosen = p.dates.slice(0, take);
          const last = chosen[chosen.length - 1] ?? date;
          return {
            occurrences: chosen.map(d => ({ date: d, startTime: plan.start, endTime: plan.end })),
            occurrenceCount: take,
            conflicts: p.conflicts.filter(c => c.date <= last).map(c => ({ ...c, reason: 'slot_taken' as string })),
            tooMany: false,
          };
        }));
      }
      setStep('preview');
    } catch (e) {
      setFormError(e instanceof AdminApiError ? e.message : 'Esikatselu epäonnistui. Yritä uudelleen.');
    } finally { setBusy(false); }
  }

  async function save() {
    setBusy(true); setFormError('');
    try {
      if (kind === 'booking' && !repeating) {
        const result = await adminApi<{ booking: { id: string } }>('/api/admin/bookings', {
          service: effectiveService, date, time: time.slice(0, 5), name: name.trim(), email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined, idempotencyKey: keyRef.current,
        });
        if (!result.booking) throw new Error();
        setCreatedCount(1);
      } else if (kind === 'booking') {
        const result = await adminApi<{ occurrences: unknown[] }>('/api/admin/booking-series', { ...seriesBody(), idempotencyKey: keyRef.current });
        setCreatedCount(result.occurrences.length);
      } else if (!repeating) {
        await adminApi('/api/admin/availability-blocks', { date, start: blockStart.slice(0, 5), end: blockEnd.slice(0, 5), reason });
        setCreatedCount(1);
      } else {
        const plan: Record<string, unknown> = {
          weekdays: effectiveWeekdays, start: blockStart.slice(0, 5), end: blockEnd.slice(0, 5), validFrom: date, reason,
          ...(ending === 'date' ? { validUntil: endDate } : {}),
        };
        if (ending === 'count' && preview) {
          // Backend series are date-bounded: end exactly at the Nth previewed date.
          plan.validUntil = preview.occurrences[preview.occurrences.length - 1]?.date ?? date;
        }
        await adminApi('/api/admin/availability-block-series', plan);
        setCreatedCount(preview?.occurrenceCount ?? 0);
      }
      setStep('done');
      onCreated(kind === 'booking' ? 'Varaus luotu.' : 'Esto tallennettu.');
    } catch (e) {
      if (e instanceof AdminApiError && e.details && typeof e.details === 'object' && 'conflicts' in e.details) {
        const d = e.details as { conflicts: Conflict[]; occurrenceCount?: number };
        setPreview(prev => prev ? { ...prev, conflicts: d.conflicts } : prev);
        setPreviewStale(true);
        setStep('preview');
      } else if (e instanceof AdminApiError && (e.code === 'slot_taken' || e.code === 'slot_not_open')) {
        setFormError('Aika varattiin juuri tai se ei ole vapaa. Valitse toinen aika.');
        setStep('details');
      } else if (e instanceof AdminApiError && e.code === 'block_conflict') {
        setFormError('Eston kohdalla on jo varaus. Esto tallennettiin vain vapaalle ajalle – tarkista kalenteri.');
      } else {
        setFormError(e instanceof AdminApiError ? e.message : 'Tallennus epäonnistui. Yritä uudelleen.');
      }
    } finally { setBusy(false); }
  }

  const endLabel = kind === 'booking' ? endFor(effectiveService, time, services) : blockEnd.slice(0, 5);
  const shown = preview ? (expanded ? preview.occurrences : preview.occurrences.slice(0, 7)) : [];

  const activeServices = services.filter(s => s.active);
  if (!activeServices.length && step !== 'done') {
    return (
      <Dialog title="Luo aika" onClose={onClose} wide>
        <p role="status">Varattavia palveluita ei löytynyt. Lisää palvelu ensin kohdassa Palvelut.</p>
      </Dialog>
    );
  }

  return (
    <Dialog title="Luo aika" onClose={onClose} wide>
      {prefill?.contactId && (
        <p className="mb-4 rounded-xl bg-pine-soft px-3 py-2 text-sm">Yhteydenotosta{prefill.contactName ? `: ${prefill.contactName}` : ''}. Tiedot on esitäytetty – tarkista ja tallenna.</p>
      )}
      {step === 'type' && (
        <div className="grid gap-3">
          <button type="button" className={primaryBtn + ' min-h-16 text-lg'} onClick={() => { setKind('booking'); setStep('details'); }}>
            Asiakasvaraus
          </button>
          <button type="button" className={btn + ' min-h-16 text-lg'} onClick={() => { setKind('block'); setStep('details'); }}>
            Estä aika
          </button>
          <p className="text-sm text-ink-soft">Asiakasvaraus näkyy asiakkaalle vahvistuksessa. Esto näkyy vain ylläpidolle.</p>
        </div>
      )}

      {step === 'details' && (
        <div className="space-y-4">
          <h3 className="font-semibold">{kind === 'booking' ? 'Asiakasvaraus' : 'Estä aika'}</h3>
          {kind === 'booking' ? (
            <>
              <Field label="Asiakkaan nimi"><input className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></Field>
              <Field label="Sähköposti"><input className={inputClass} type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></Field>
              <Field label="Puhelin (valinnainen)"><input className={inputClass} value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></Field>
              <Field label="Palvelu">
                <select className={inputClass} value={effectiveService} onChange={e => setService(e.target.value)}>
                  {services.filter(s => s.active).map(s => <option key={s.id} value={s.slug}>{s.name} · {s.duration_minutes} min</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Ensimmäinen päivä"><input className={inputClass} type="date" value={date} min={today} onChange={e => setDate(e.target.value)} required /></Field>
                <Field label="Kellonaika"><input className={inputClass} type="time" value={time} onChange={e => setTime(e.target.value)} required /></Field>
              </div>
              {endLabel && <p className="text-sm text-ink-soft">Kesto palvelun mukaan: {formatTimeDot(time.slice(0, 5))}–{formatTimeDot(endLabel)}.</p>}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Päivä"><input className={inputClass} type="date" value={date} min={today} onChange={e => setDate(e.target.value)} required /></Field>
                <Field label="Alkaa"><input className={inputClass} type="time" value={blockStart} onChange={e => setBlockStart(e.target.value)} required /></Field>
                <Field label="Päättyy"><input className={inputClass} type="time" value={blockEnd} onChange={e => setBlockEnd(e.target.value)} required /></Field>
              </div>
              <div>
                <span id="reason-chips-label" className={labelClass}>Syy (näkyy vain ylläpidolle)</span>
                <div role="group" aria-labelledby="reason-chips-label" className="mb-2 flex flex-wrap gap-2">
                  {BLOCK_REASONS.map(r => (
                    <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}
                      className={`min-h-11 rounded-full border px-4 text-sm ${reason === r ? 'border-pine bg-pine text-paper' : 'border-line'}`}>{r}</button>
                  ))}
                </div>
                <input aria-label="Syy omin sanoin" className={inputClass} value={reason} maxLength={200} onChange={e => setReason(e.target.value)} placeholder="Esim. Lounas" />
              </div>
            </>
          )}
          {formError && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{formError}</p>}
          <div className="flex flex-col gap-2">
            <button type="button" className={primaryBtn} onClick={() => { if (validateDetails()) setStep('recurrence'); }}>Jatka</button>
            {!prefill?.type && <button type="button" className={btn} onClick={() => setStep('type')}>Takaisin</button>}
          </div>
        </div>
      )}

      {step === 'recurrence' && (
        <div className="space-y-4">
          <h3 className="font-semibold">Toistuvuus</h3>
          <fieldset>
            <legend className="sr-only">Toistuvuus</legend>
            <div className="space-y-2">
              {([['none', 'Ei toistu'], ['weekly', 'Joka viikko'], ['everyTwoWeeks', 'Joka toinen viikko'], ['custom', 'Mukautettu']] as const).map(([value, label]) => (
                <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3">
                  <input type="radio" name="recurrence" value={value} checked={recurrence === value} onChange={() => setRecurrence(value)} className="h-5 w-5" />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {recurrence === 'custom' && (
            <div className="space-y-3 rounded-2xl bg-paper-deep p-4">
              <Field label="Toistuu joka">
                <span className="flex items-center gap-2">
                  <input aria-label="Toistuu joka N. viikko" className={inputClass} type="number" min={1} max={12} value={intervalWeeks} onChange={e => setIntervalWeeks(Number(e.target.value))} />
                  <span aria-hidden="true">. viikko</span>
                </span>
              </Field>
              <fieldset>
                <legend className={labelClass}>Viikonpäivät</legend>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS_SHORT.map((short, i) => (
                    <button key={short} type="button" aria-pressed={weekdays.includes(i + 1)}
                      onClick={() => setWeekdays(w => w.includes(i + 1) ? w.filter(d => d !== i + 1) : [...w, i + 1])}
                      aria-label={WEEKDAYS_LONG[i]}
                      className={`flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 font-medium ${weekdays.includes(i + 1) ? 'border-pine bg-pine text-paper' : 'border-line'}`}>
                      {short}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          {repeating && (
            <fieldset>
              <legend className={labelClass}>Päättyy</legend>
              <div className="space-y-2">
                {kind === 'block' && (
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3">
                    <input type="radio" name="ending" value="never" checked={ending === 'never'} onChange={() => setEnding('never')} className="h-5 w-5" />
                    <span>Jatkuu toistaiseksi</span>
                  </label>
                )}
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3">
                  <input type="radio" name="ending" value="date" checked={ending === 'date'} onChange={() => setEnding('date')} className="h-5 w-5" />
                  <span>Päättyy päivänä</span>
                </label>
                {ending === 'date' && <input aria-label="Päättymispäivä" className={inputClass} type="date" value={endDate} min={date} onChange={e => setEndDate(e.target.value)} />}
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3">
                  <input type="radio" name="ending" value="count" checked={ending === 'count'} onChange={() => setEnding('count')} className="h-5 w-5" />
                  <span>Kertojen jälkeen</span>
                </label>
                {ending === 'count' && (
                  <span className="flex items-center gap-2">
                    <input aria-label="Kertojen määrä" className={inputClass} type="number" min={2} max={40} value={count} onChange={e => setCount(Number(e.target.value))} />
                    <span aria-hidden="true">kertaa (2–40)</span>
                  </span>
                )}
              </div>
              {kind === 'booking' && <p className="mt-2 text-sm text-ink-soft">Varausikkuna: enintään 40 kertaa sarjassa. Pidemmät kokonaisuudet jaetaan useampaan sarjaan.</p>}
            </fieldset>
          )}
          <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm" aria-live="polite">
            {summarizeRecurrence(choice)}
            {repeating && ending === 'date' && endDate && ` · päättyy ${formatDayShort(endDate)}`}
            {repeating && ending === 'count' && ` · ${count} kertaa`}
            {repeating && ending === 'never' && ' · jatkuu toistaiseksi'}
          </p>
          {formError && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{formError}</p>}
          <div className="flex flex-col gap-2">
            {!repeating
              ? <button type="button" className={primaryBtn} onClick={() => { if (validateRecurrence()) setStep('confirm'); }}>Tarkista ja tallenna</button>
              : <button type="button" disabled={busy} className={primaryBtn} onClick={() => { if (validateRecurrence()) void loadPreview(); }}>
                {busy ? 'Tarkistetaan…' : 'Esikatsele ajat'}
              </button>}
            <button type="button" className={btn} onClick={() => setStep('details')}>Takaisin</button>
          </div>
        </div>
      )}

      {step === 'preview' && preview && (
        <div className="space-y-4">
          <h3 className="font-semibold">Esikatselu</h3>
          {previewStale && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">Tilanne muuttui tarkistuksen jälkeen – alla tuoreet esteet. Sarjaa ei luotu.</p>}
          {preview.tooMany && (
            <div role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">
              <p className="font-semibold">Sarjassa olisi {preview.occurrenceCount} aikaa – enintään 40 sallitaan.</p>
              <p>Lyhennä ajanjaksoa tai jaa kokonaisuus useampaan sarjaan. Mitään ei luotu.</p>
            </div>
          )}
          {!preview.tooMany && (
            <>
              <p className="text-lg font-semibold" aria-live="polite">
                {kind === 'booking' ? `Luodaan ${preview.occurrenceCount} aikaa` : `Estetään ${preview.occurrenceCount} aikaa`}
              </p>
              <p className="text-sm text-ink-soft">
                {summarizeRecurrence(choice)}
                {ending === 'date' && endDate && ` · päättyy ${formatDayShort(endDate)}`}
                {ending === 'count' && ` · ${count} kertaa`}
                {ending === 'never' && ' · jatkuu toistaiseksi'}
              </p>
            </>
          )}
          {preview.conflicts.length > 0 && (
            <div role="alert" className="rounded-2xl border border-[#b3261e]/30 bg-[#f7d9d6]/40 p-4">
              <p className="mb-2 font-semibold">Näitä aikoja ei ole vapaana:</p>
              <ul className="space-y-2">
                {preview.conflicts.map(c => {
                  const label = conflictReasonLabel(c.reason);
                  return (
                    <li key={`${c.date}-${c.time}`} className="text-sm">
                      <span className="font-semibold">{formatDayShort(c.date)} klo {formatTimeDot(c.time)}</span>
                      {` – ${label.title}. ${label.hint}`}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-sm font-medium">Sarjaa ei luoda, ennen kuin kaikki ajat ovat vapaina. Muokkaa valintaa.</p>
            </div>
          )}
          {!preview.tooMany && preview.conflicts.length === 0 && (
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {shown.map(o => (
                <li key={`${o.date}-${o.startTime}`} className="px-3 py-2 text-sm">
                  {formatDayShort(o.date)} klo {formatTimeDot(o.startTime)}–{formatTimeDot(o.endTime)}
                </li>
              ))}
            </ul>
          )}
          {!preview.tooMany && preview.occurrenceCount > 7 && (
            <button type="button" className={btn} aria-expanded={expanded} onClick={() => setExpanded(e => !e)}>
              {expanded ? 'Näytä vähemmän' : `Näytä kaikki ${preview.occurrenceCount} aikaa`}
            </button>
          )}
          <div className="flex flex-col gap-2">
            {!preview.tooMany && preview.conflicts.length === 0 && (
              <button type="button" className={primaryBtn} onClick={() => setStep('confirm')}>Tarkista ja tallenna</button>
            )}
            <button type="button" className={btn} onClick={() => setStep('recurrence')}>Takaisin muokkaamaan</button>
          </div>
        </div>
      )}

      {step === 'confirm' && (
        <div className="space-y-4">
          <h3 className="font-semibold">Tarkista ja tallenna</h3>
          <dl className="space-y-2 rounded-2xl border border-line p-4 text-[0.95rem]">
            {kind === 'booking' ? (
              <>
                <div><dt className="text-ink-soft">Asiakas</dt><dd className="font-medium">{name} · {email}{phone ? ` · ${phone}` : ''}</dd></div>
                <div><dt className="text-ink-soft">Palvelu</dt><dd>{services.find(s => s.slug === effectiveService)?.name}</dd></div>
                {!repeating && <div><dt className="text-ink-soft">Aika</dt><dd className="font-medium">{formatDayLong(date)} klo {formatTimeDot(time.slice(0, 5))}{endLabel ? `–${formatTimeDot(endLabel)}` : ''}</dd></div>}
              </>
            ) : (
              <>
                {!repeating && <div><dt className="text-ink-soft">Esto</dt><dd className="font-medium">{formatDayLong(date)} klo {formatTimeDot(blockStart.slice(0, 5))}–{formatTimeDot(blockEnd.slice(0, 5))}</dd></div>}
                {reason && <div><dt className="text-ink-soft">Syy</dt><dd>{reason}</dd></div>}
              </>
            )}
            {repeating && preview && !preview.tooMany && preview.conflicts.length === 0 && (
              <div><dt className="text-ink-soft">{kind === 'booking' ? 'Sarja' : 'Estot'}</dt>
                <dd>{summarizeRecurrence(choice)} · {preview.occurrenceCount} aikaa · {formatDayShort(preview.occurrences[0]?.date ?? date)} – {formatDayShort(preview.occurrences[preview.occurrences.length - 1]?.date ?? date)}</dd></div>
            )}
          </dl>
          {formError && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{formError}</p>}
          <div className="flex flex-col gap-2">
            <button type="button" disabled={busy} className={primaryBtn} onClick={() => void save()}>
              {busy ? 'Tallennetaan…' : repeating ? `Tallenna ${preview?.occurrenceCount ?? ''} aikaa` : 'Tallenna'}
            </button>
            <button type="button" disabled={busy} className={btn} onClick={() => setStep(repeating ? 'preview' : 'recurrence')}>Takaisin</button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4">
          <p role="status" className="rounded-2xl bg-pine-soft p-4 font-medium">
            {kind === 'booking'
              ? createdCount > 1 ? `${createdCount} aikaa luotu. Vahvistus on lähetysjonossa.` : 'Aika luotu. Vahvistus on lähetysjonossa.'
              : createdCount > 1 ? `${createdCount} estopäivää tallennettu.` : 'Esto tallennettu.'}
          </p>
          <button type="button" className={primaryBtn} onClick={onClose}>Valmis</button>
        </div>
      )}
    </Dialog>
  );
}
