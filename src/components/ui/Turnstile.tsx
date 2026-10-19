"use client";
import { useEffect, useRef, useState } from 'react';

type TurnstileApi = { render(element: HTMLElement,options: Record<string,unknown>): string; remove(id: string): void };
declare global { interface Window { turnstile?: TurnstileApi } }
let loader: Promise<void> | null = null;
function loadScript() {
  if (window.turnstile) return Promise.resolve();
  return loader ??= new Promise<void>((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true; script.onload = () => resolve(); script.onerror = reject;
    document.head.appendChild(script);
  });
}
export function Turnstile({action,onToken,reset = 0,defer = false}: {action:string;onToken:(token:string) => void;reset?:number;defer?:boolean}) {
  const target = useRef<HTMLDivElement>(null), callback = useRef(onToken);
  const [error,setError] = useState('');
  useEffect(() => { callback.current = onToken; },[onToken]);
  useEffect(() => {
    let cancelled = false, id: string | undefined;
    callback.current('');
    const start = () => { void (async () => {
      const response = await fetch('/api/config');
      const config = await response.json() as {turnstileSiteKey?:string};
      if (!config.turnstileSiteKey) throw new Error();
      if (cancelled) return;
      await loadScript();
      if (cancelled || !target.current) return;
      id = window.turnstile!.render(target.current,{sitekey:config.turnstileSiteKey,action,
        callback:(token:string) => callback.current(token),'expired-callback':() => callback.current(''),
        'error-callback':() => { callback.current(''); setError('Tarkistus epäonnistui. Lataa sivu uudelleen.'); }});
    })().catch(() => { if (!cancelled) setError('Lomake ei ole vielä käytettävissä. Yritä myöhemmin uudelleen.'); }); };
    let observer: IntersectionObserver | undefined;
    // Below-fold contact verification need not compete with the initial paint.
    // Start shortly before it scrolls into view; submission still needs a token.
    if (defer && target.current && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); start(); }
      }, { rootMargin: '200px' });
      observer.observe(target.current);
    } else start();
    return () => { cancelled = true; observer?.disconnect(); if (id) window.turnstile?.remove(id); };
  },[action,reset,defer]);
  return <div><div ref={target} className="min-h-[65px]" />{error && <p role="alert" className="text-error">{error}</p>}</div>;
}
