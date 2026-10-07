"use client";

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminApiError, adminApi, setCsrfToken } from '@/lib/cloudflare/client';
import { Card, PageHeader } from '@/components/admin/ui';
import { buttonClass } from '@/components/ui/ButtonLink';
import { formatDayLong, helsinkiToday, nextDateForWeekday, suggestFromMessage, WEEKDAYS_LONG } from './calendarFi';

const btn = buttonClass('secondary', 'disabled:opacity-50');

type Contact = { id: string; name: string; email: string; phone: string | null; message: string; created_at: number };

export function ContactsSection() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let active = true;
    adminApi<{ csrf: string }>('/api/admin/session')
      .then(s => setCsrfToken(s.csrf))
      .then(() => adminApi<{ contacts: Contact[] }>('/api/admin/contacts?limit=50'))
      .then(v => { if (active) setContacts(v.contacts); })
      .catch((e: unknown) => { if (active) setStatus(e instanceof AdminApiError ? e.message : 'Tietojen lataus epäonnistui.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  if (!ready) return <p role="status">Ladataan…</p>;
  return (
    <div>
      <PageHeader title="Yhteydenotot" lead="Yhteydenottolomakkeen viestit. Varausta ei luoda automaattisesti – tarkista viesti ja luo varaus napilla." />
      {status && <p role="status" className="mb-4 rounded-xl bg-paper-deep p-4">{status}</p>}
      {contacts.length === 0 && <Card><p>Ei yhteydenottoja.</p></Card>}
      <ul className="space-y-4">
        {contacts.map(c => {
          const suggestion = suggestFromMessage(c.message);
          const params = new URLSearchParams({ luo: 'varaus', nimi: c.name, sp: c.email, yhteys: c.id, yhteysnimi: c.name });
          if (c.phone) params.set('puh', c.phone);
          if (suggestion) {
            params.set('pvm', nextDateForWeekday(helsinkiToday(), suggestion.weekday));
            params.set('klo', suggestion.time);
          }
          return (
            <li key={c.id}>
              <Card>
                <p className="font-semibold">{c.name} · {c.email}{c.phone ? ` · ${c.phone}` : ''}</p>
                <p className="mt-1 text-sm text-ink-soft">{formatDayLong(new Date(c.created_at).toISOString().slice(0, 10))}</p>
                <p className="mt-2 whitespace-pre-wrap text-[0.95rem]">{c.message}</p>
                {suggestion && (
                  <p className="mt-2 rounded-xl bg-pine-soft px-3 py-2 text-sm">
                    Ehdotus viestin perusteella: {WEEKDAYS_LONG[suggestion.weekday - 1].toLowerCase()} klo {suggestion.time.replace(':', '.')} – tarkista kalenterista.
                  </p>
                )}
                <Link href={`/admin/kalenteri?${params.toString()}`} className={btn + ' mt-3 inline-flex min-h-11 items-center'}>
                  Luo varaus
                </Link>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
