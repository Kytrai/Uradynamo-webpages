"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/components/brand/BrandMark';
import { buttonClass } from '@/components/ui/ButtonLink';
import { Turnstile } from '@/components/ui/Turnstile';
import { inputClass, labelClass } from './ui';

type Mode = 'password' | 'link';

const loginErrors: Record<string,string> = {
  invalid_login: 'Sähköposti tai salasana on väärin. Viiden väärän yrityksen jälkeen tili lukittuu 15 minuutiksi.',
  rate_limited: 'Liian monta yritystä. Odota 15 minuuttia ja yritä uudelleen.',
  turnstile_failed: 'Ihmistarkistus epäonnistui. Odota hetki ja yritä uudelleen.',
};

export function CloudflareLogin() {
  const router = useRouter();
  const [mode,setMode] = useState<Mode>('password');
  const [email,setEmail] = useState(''), [password,setPassword] = useState(''), [showPassword,setShowPassword] = useState(false);
  const [token,setToken] = useState(''), [status,setStatus] = useState<{ok:boolean;text:string} | null>(null), [busy,setBusy] = useState(false);
  const [reset,setReset] = useState(0), [magic,setMagic] = useState('');
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token');
    let active = true;
    if (value) { history.replaceState(null,'','/admin/login'); queueMicrotask(() => {if (active) setMagic(value);}); }
    return () => {active = false;};
  },[]);

  async function post(path: string, body: unknown) {
    const response = await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    return { response, data: await response.json().catch(() => ({})) as {error?:string;mustChangePassword?:boolean} };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setStatus(null);
    try {
      if (magic) {
        const { response } = await post('/api/admin/verify',{token:magic});
        if (!response.ok) { setStatus({ok:false,text:'Kirjautumislinkki on vanhentunut tai jo käytetty. Pyydä uusi linkki.'}); setMagic(''); setMode('link'); return; }
        router.push('/admin/tili'); router.refresh(); return;
      }
      if (mode === 'password') {
        const { response,data } = await post('/api/admin/password-login',{email,password,turnstileToken:token});
        if (!response.ok) { setStatus({ok:false,text:loginErrors[data.error ?? ''] ?? 'Kirjautuminen ei onnistunut. Yritä hetken kuluttua uudelleen.'}); return; }
        setPassword('');
        router.push(data.mustChangePassword ? '/admin/tili' : '/admin'); router.refresh(); return;
      }
      const { response,data } = await post('/api/admin/login',{email,turnstileToken:token});
      if (response.status === 503 && data.error === 'email_not_configured') {
        setStatus({ok:false,text:'Salasanan palautus sähköpostilla ei ole vielä käytössä, koska sähköpostipalvelua ei ole määritetty. Ota yhteyttä sivuston tekniseen ylläpitäjään.'}); return;
      }
      if (!response.ok) { setStatus({ok:false,text:loginErrors[data.error ?? ''] ?? 'Linkin lähetys ei onnistunut. Yritä myöhemmin uudelleen.'}); return; }
      setStatus({ok:true,text:'Jos osoitteella on ylläpito-oikeus, saat kirjautumislinkin sähköpostiisi. Linkki on voimassa 15 minuuttia. Kirjautumisen jälkeen voit asettaa uuden salasanan.'});
    } catch { setStatus({ok:false,text:'Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen.'}); }
    finally { setBusy(false); setToken(''); setReset(n => n + 1); }
  }

  const switchMode = (next: Mode) => { setMode(next); setStatus(null); setPassword(''); };

  return <main className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10"><div className="w-full max-w-sm">
    <BrandMark className="mx-auto h-16 w-auto" /><h1 className="my-6 text-center text-2xl">UraDynamo ylläpito</h1>
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-white/70 p-6" aria-labelledby="login-title">
      <h2 id="login-title" className="font-sans text-lg font-semibold">{magic ? 'Vahvista kirjautuminen' : mode === 'password' ? 'Kirjaudu sisään' : 'Unohtunut salasana'}</h2>
      {magic ? <p>Vahvista kirjautuminen avataksesi ylläpidon. Voit sen jälkeen asettaa uuden salasanan.</p> : <>
        {mode === 'link' && <p className="text-sm text-ink-soft">Saat sähköpostiisi kertakäyttöisen kirjautumislinkin. Kirjautumisen jälkeen voit asettaa uuden salasanan.</p>}
        <div>
          <label htmlFor="login-email" className={labelClass}>Sähköposti</label>
          <input id="login-email" type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className={inputClass} />
        </div>
        {mode === 'password' && <div>
          <label htmlFor="login-password" className={labelClass}>Salasana</label>
          <div className="flex gap-2">
            <input id="login-password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password}
              onChange={e => setPassword(e.target.value)} className={inputClass} />
            <button type="button" onClick={() => setShowPassword(v => !v)} aria-pressed={showPassword} aria-controls="login-password"
              className="min-h-12 shrink-0 rounded-xl border border-ink/20 px-3 text-sm hover:bg-paper-deep">{showPassword ? 'Piilota' : 'Näytä'}</button>
          </div>
        </div>}
        <Turnstile action="admin-login" onToken={setToken} reset={reset} />
      </>}
      <button className={buttonClass('primary','w-full disabled:opacity-50')} disabled={busy || (!magic && !token)}>
        {busy ? 'Odota…' : magic ? 'Kirjaudu' : mode === 'password' ? 'Kirjaudu' : 'Lähetä kirjautumislinkki'}
      </button>
      {status && <p role={status.ok ? 'status' : 'alert'} className={`break-words ${status.ok ? 'text-pine' : 'text-error'}`}>{status.text}</p>}
      {!magic && <button type="button" onClick={() => switchMode(mode === 'password' ? 'link' : 'password')} className="min-h-11 w-full text-center text-[0.95rem] text-pine underline">
        {mode === 'password' ? 'Unohditko salasanan?' : 'Takaisin salasanakirjautumiseen'}
      </button>}
    </form></div></main>;
}
