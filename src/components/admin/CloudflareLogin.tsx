"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/components/brand/BrandMark';
import { buttonClass } from '@/components/ui/ButtonLink';
import { Turnstile } from '@/components/ui/Turnstile';
import { inputClass } from './ui';

export function CloudflareLogin() {
  const router = useRouter();
  const [email,setEmail] = useState(''), [token,setToken] = useState(''), [status,setStatus] = useState(''), [busy,setBusy] = useState(false);
  const [reset,setReset] = useState(0), [magic,setMagic] = useState('');
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token');
    let active = true;
    if (value) { history.replaceState(null,'','/admin/login'); queueMicrotask(() => {if (active) setMagic(value);}); }
    return () => {active = false;};
  },[]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setStatus('');
    try {
      const response = await fetch(magic ? '/api/admin/verify' : '/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(magic ? {token:magic} : {email,turnstileToken:token})});
      if (response.status === 503 && (await response.json().catch(() => ({}))).error === 'email_not_configured') {
        setStatus('Kirjautuminen ei ole vielä käytössä: sähköpostipalvelua ei ole määritetty.'); return;
      }
      if (!response.ok) throw new Error();
      if (magic) { router.push('/admin'); router.refresh(); return; }
      setStatus('Jos osoitteella on ylläpito-oikeus, saat kirjautumislinkin sähköpostiisi. Linkki on voimassa 15 minuuttia.');
    } catch { setStatus('Kirjautuminen ei onnistunut. Pyydä uusi linkki tai yritä myöhemmin uudelleen.'); }
    finally { setBusy(false); setToken(''); setReset(n => n + 1); }
  }
  return <main className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10"><div className="w-full max-w-sm">
    <BrandMark className="mx-auto h-16 w-auto" /><h1 className="my-6 text-center text-2xl">UraDynamo ylläpito</h1>
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-white/70 p-6">
      {magic ? <p>Vahvista kirjautuminen avataksesi ylläpidon.</p> : <><label className="block">Sähköposti<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={inputClass} /></label>
        <Turnstile action="admin-login" onToken={setToken} reset={reset} /></>}
      <button className={buttonClass('primary','w-full disabled:opacity-50')} disabled={busy || (!magic && !token)}>{busy ? 'Odota…' : magic ? 'Kirjaudu' : 'Lähetä kirjautumislinkki'}</button>
      {status && <p role="status">{status}</p>}
    </form></div></main>;
}
