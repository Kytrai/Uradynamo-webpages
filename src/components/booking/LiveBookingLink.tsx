"use client";
import Link from 'next/link';
import {useEffect,useState} from 'react';
export function LiveBookingLink({slug,title}:{slug:string;title:string}){
  const [available,setAvailable]=useState(false);
  useEffect(()=>{const a=new AbortController();void fetch('/api/booking/services',{cache:'no-store',signal:a.signal}).then(r=>r.ok?r.json():null).then(b=>{if(!a.signal.aborted)setAvailable(Boolean(b?.services?.some((s:{slug:string})=>s.slug===slug)));}).catch(()=>{});return()=>a.abort();},[slug]);
  return available?<Link href={`/ajanvaraus?palvelu=${encodeURIComponent(slug)}`} className="group inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold text-pine sm:col-span-11 sm:col-start-2"><span className="link-underline">Varaa aika</span><span aria-hidden="true">→</span><span className="sr-only">: {title}</span></Link>:null;
}
