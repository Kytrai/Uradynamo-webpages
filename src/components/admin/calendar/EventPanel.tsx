"use client";

import { useEffect, useState } from 'react';
import { AdminApiError, adminApi } from '@/lib/cloudflare/client';
import { Badge } from '@/components/admin/ui';
import { buttonClass } from '@/components/ui/ButtonLink';
import { Dialog } from './Dialog';
import { formatDayLong, formatDayShort, formatTimeDot, helsinkiToday } from './calendarFi';
import type { CreatePrefill, SelectedEvent } from './types';

const btn = buttonClass('secondary', 'disabled:opacity-50');
const dangerBtn = 'flex min-h-12 items-center justify-center rounded-xl bg-[#b3261e] px-4 font-medium text-white disabled:opacity-50';

type SeriesOccurrence = { id: string; booking_date: string; start_time: string; end_time: string; status: string; starts_at: number };

function apiMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.code === 'cannot_cancel') return 'Aikaa ei voitu perua. Se on ehkä jo peruttu tai alkanut.';
    if (error.code === 'not_found') return 'Tietoa ei löytynyt. Päivitä näkymä.';
    return error.message;
  }
  return 'Tallennus epäonnistui. Yritä uudelleen.';
}

function BookingPanel({ booking, onChanged, onReplace, onClose }: {
  booking: SelectedEvent & { kind: 'booking' };
  onChanged: (message: string) => void; onReplace: (prefill: CreatePrefill) => void; onClose: () => void;
}) {
  const b = booking.booking;
  const today = helsinkiToday();
  const [now] = useState(() => Date.now());
  const [detail, setDetail] = useState<{ occurrences: SeriesOccurrence[] } | null>(null);
  const [scope, setScope] = useState<'single' | 'future' | 'all'>('single');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!b.series_id) return;
    let active = true;
    adminApi<{ occurrences: SeriesOccurrence[] }>(`/api/admin/booking-series/${b.series_id}`)
      .then(d => { if (active) setDetail(d); })
      .catch(() => { if (active) setError('Sarjan tietojen lataus epäonnistui.'); });
    return () => { active = false; };
  }, [b.series_id]);
  const upcoming = (detail?.occurrences ?? []).filter(o => o.status === 'confirmed' && o.booking_date >= b.booking_date);
  const scopeCount = scope === 'single' ? 1 : scope === 'future' ? upcoming.length : (detail?.occurrences ?? []).filter(o => o.status === 'confirmed').length;
  const scopeText = scope === 'single'
    ? `Perutaan aika ${formatDayLong(b.booking_date)} klo ${formatTimeDot(b.start_time)}.`
    : scope === 'future'
      ? `Perutaan tämä ja ${upcoming.length - 1} tulevaa aikaa (yhteensä ${upcoming.length}).`
      : `Perutaan koko sarja (${scopeCount} tulevaa aikaa). Menneet ajat säilyvät historiassa.`;
  async function cancel() {
    setBusy(true); setError('');
    try {
      if (b.series_id) {
        await adminApi(`/api/admin/booking-series/${b.series_id}/cancel`, { mode: scope, date: b.booking_date });
        onChanged(scope === 'single' ? 'Aika peruttu.' : `${scopeCount} aikaa peruttu. Historia säilyy.`);
      } else {
        await adminApi(`/api/admin/bookings/${b.id}/cancel`, {});
        onChanged('Varaus peruttu. Ilmoitus on lähetysjonossa.');
      }
      onClose();
    } catch (e) { setError(apiMessage(e)); } finally { setBusy(false); }
  }
  const past = b.starts_at <= now;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={b.status === 'cancelled' ? 'grey' : 'green'}>{b.status === 'cancelled' ? 'Peruttu' : 'Vahvistettu'}</Badge>
        {b.series_id && <Badge tone="green">Kuuluu sarjaan</Badge>}
      </div>
      <dl className="space-y-2 text-[0.95rem]">
        <div><dt className="text-ink-soft">Aika</dt><dd className="font-semibold">{formatDayLong(b.booking_date)} klo {formatTimeDot(b.start_time)}–{formatTimeDot(b.end_time)}</dd></div>
        <div><dt className="text-ink-soft">Palvelu</dt><dd>{b.service_name}</dd></div>
        <div><dt className="text-ink-soft">Asiakas</dt><dd>{b.customer_name} · {b.customer_email}{b.customer_phone ? ` · ${b.customer_phone}` : ''}</dd></div>
        {b.notes && <div><dt className="text-ink-soft">Lisätiedot</dt><dd>{b.notes}</dd></div>}
        {detail && <div><dt className="text-ink-soft">Sarja</dt><dd>{detail.occurrences.length} aikaa yhteensä, joista {detail.occurrences.filter(o => o.status === 'confirmed').length} voimassa.</dd></div>}
      </dl>
      {b.status === 'confirmed' && !past && !confirming && (
        <div className="flex flex-col gap-2">
          <button type="button" className={btn} onClick={() => onReplace({
            type: 'booking', name: b.customer_name, email: b.customer_email, phone: b.customer_phone ?? undefined,
            date: b.booking_date >= today ? b.booking_date : today,
          })}>Luo korvaava aika</button>
          <button type="button" className={dangerBtn} onClick={() => setConfirming(true)}>Peru aika</button>
        </div>
      )}
      {b.status === 'confirmed' && !past && confirming && (
        <div className="rounded-2xl bg-paper-deep p-4">
          {b.series_id && (
            <fieldset className="mb-3">
              <legend className="mb-2 font-medium">Laajuus</legend>
              <div className="space-y-2">
                {([['single', 'Vain tämä aika'], ['future', 'Tämä ja tulevat'], ['all', 'Koko sarja']] as const).map(([value, label]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="radio" name="cancel-scope" value={value} checked={scope === value} onChange={() => setScope(value)} className="h-5 w-5" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <p className="mb-3 font-medium">{scopeText}</p>
          <p className="mb-3 text-sm text-ink-soft">Peruutetut ajat säilyvät historiassa. Asiakkaalle lähtee ilmoitus.</p>
          <div className="flex flex-col gap-2">
            <button type="button" disabled={busy} className={dangerBtn} onClick={() => void cancel()}>
              {busy ? 'Perutaan…' : scope === 'single' ? 'Vahvista peruutus' : `Vahvista (${scopeCount} aikaa)`}
            </button>
            <button type="button" disabled={busy} className={btn} onClick={() => setConfirming(false)}>Takaisin</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{error}</p>}
    </div>
  );
}

function OneOffBlockPanel({ block, onChanged, onClose }: {
  block: SelectedEvent & { kind: 'oneOffBlock' }; onChanged: (m: string) => void; onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true); setError('');
    try {
      await adminApi(`/api/admin/availability-blocks/${block.block.id}`, {}, 'DELETE');
      onChanged('Esto poistettu. Aika on taas varattavissa.');
      onClose();
    } catch { setError('Eston poisto epäonnistui. Yritä uudelleen.'); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <p><Badge tone="grey">Estetty</Badge></p>
      <dl className="space-y-2 text-[0.95rem]">
        <div><dt className="text-ink-soft">Aika</dt><dd className="font-semibold">{formatDayLong(block.block.date)} klo {formatTimeDot(block.block.start_time)}–{formatTimeDot(block.block.end_time)}</dd></div>
        {block.block.reason && <div><dt className="text-ink-soft">Syy (näkyy vain ylläpidolle)</dt><dd>{block.block.reason}</dd></div>}
      </dl>
      {!confirming
        ? <button type="button" className={btn} onClick={() => setConfirming(true)}>Poista esto</button>
        : <div className="rounded-2xl bg-paper-deep p-4">
          <p className="mb-3 font-medium">Poistetaanko esto {formatDayShort(block.block.date)} klo {formatTimeDot(block.block.start_time)}? Aika vapautuu varattavaksi.</p>
          <div className="flex flex-col gap-2">
            <button type="button" disabled={busy} className={dangerBtn} onClick={() => void remove()}>{busy ? 'Poistetaan…' : 'Vahvista poisto'}</button>
            <button type="button" disabled={busy} className={btn} onClick={() => setConfirming(false)}>Takaisin</button>
          </div>
        </div>}
      {error && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{error}</p>}
    </div>
  );
}

function BlockInstancePanel({ instance, onChanged, onClose }: {
  instance: SelectedEvent & { kind: 'blockInstance' }; onChanged: (m: string) => void; onClose: () => void;
}) {
  const i = instance.instance;
  const [action, setAction] = useState<'none' | 'skip' | 'cancel'>('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    setBusy(true); setError('');
    try {
      if (action === 'skip') {
        await adminApi(`/api/admin/availability-block-series/${i.series_id}/skip`, { date: i.date });
        onChanged(`Päivä ${formatDayShort(i.date)} vapautettu. Muut estopäivät säilyvät.`);
      } else {
        await adminApi(`/api/admin/availability-block-series/${i.series_id}/cancel`, {});
        onChanged('Estosarja lopetettu. Menneet päivät säilyvät ennallaan.');
      }
      onClose();
    } catch (e) { setError(apiMessage(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap gap-2"><Badge tone="grey">Estetty</Badge><Badge tone="grey">Toistuva esto</Badge></p>
      <dl className="space-y-2 text-[0.95rem]">
        <div><dt className="text-ink-soft">Aika</dt><dd className="font-semibold">{formatDayLong(i.date)} klo {formatTimeDot(i.start_time)}–{formatTimeDot(i.end_time)}</dd></div>
        {i.reason && <div><dt className="text-ink-soft">Syy (näkyy vain ylläpidolle)</dt><dd>{i.reason}</dd></div>}
      </dl>
      {action === 'none' && (
        <div className="flex flex-col gap-2">
          <button type="button" className={btn} onClick={() => setAction('skip')}>Vapauta tämä päivä</button>
          <button type="button" className={dangerBtn} onClick={() => setAction('cancel')}>Lopeta koko estosarja</button>
        </div>
      )}
      {action !== 'none' && (
        <div className="rounded-2xl bg-paper-deep p-4">
          <p className="mb-3 font-medium">
            {action === 'skip'
              ? `Vapautetaanko ${formatDayShort(i.date)} klo ${formatTimeDot(i.start_time)}? Muut estopäivät säilyvät.`
              : 'Lopetetaanko koko estosarja? Esto lakkaa kaikilta tulevilta päiviltä.'}
          </p>
          <div className="flex flex-col gap-2">
            <button type="button" disabled={busy} className={dangerBtn} onClick={() => void run()}>{busy ? 'Tallennetaan…' : 'Vahvista'}</button>
            <button type="button" disabled={busy} className={btn} onClick={() => setAction('none')}>Takaisin</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-[#f7d9d6] p-3 text-sm">{error}</p>}
    </div>
  );
}

export function EventPanel({ event, onChanged, onReplace, onClose }: {
  event: SelectedEvent; onChanged: (message: string) => void; onReplace: (prefill: CreatePrefill) => void; onClose: () => void;
}) {
  const title = event.kind === 'booking' ? 'Varauksen tiedot' : 'Eston tiedot';
  return (
    <Dialog title={title} onClose={onClose}>
      {event.kind === 'booking' && <BookingPanel booking={event} onChanged={onChanged} onReplace={onReplace} onClose={onClose} />}
      {event.kind === 'oneOffBlock' && <OneOffBlockPanel block={event} onChanged={onChanged} onClose={onClose} />}
      {event.kind === 'blockInstance' && <BlockInstancePanel instance={event} onChanged={onChanged} onClose={onClose} />}
    </Dialog>
  );
}
