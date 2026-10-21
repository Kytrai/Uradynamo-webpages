"use client";
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {BookingFlow,type BookingServiceOption} from './BookingFlow';
import {bookingTexts} from '@/content/booking';
import {buttonClass} from '@/components/ui/ButtonLink';
/** Only the page shell is static. Every mount checks live readiness and services. */
export function LiveBooking(){
  const [data,setData]=useState<{services:BookingServiceOption[];initialService?:string}|null|undefined>(undefined);
  useEffect(()=>{const abort=new AbortController();Promise.all([
    fetch('/api/config',{cache:'no-store',signal:abort.signal}).then(r=>{if(!r.ok)throw Error();return r.json();}),
    fetch('/api/booking/services',{cache:'no-store',signal:abort.signal}).then(r=>{if(!r.ok)throw Error();return r.json();}),
  ]).then(([config,body])=>setData(config.bookingEnabled&&body.services?.length?{services:body.services,initialService:new URLSearchParams(window.location.search).get('palvelu') ?? undefined}:null)).catch(()=>{if(!abort.signal.aborted)setData(null);});return()=>abort.abort();},[]);
  return <>{data&&<p className="mt-5 text-lead text-ink-soft">{bookingTexts.lead}</p>}<div className="mt-12 lg:mt-16">{data===undefined?<p role="status">Haetaan ajanvarauksen tietoja…</p>:data?<BookingFlow {...data}/>:<div className="max-w-2xl rounded-[1.5rem] bg-paper-deep p-8 sm:p-10"><p className="text-lead">{bookingTexts.unavailable}</p><Link href="/yhteystiedot" className={buttonClass('primary','mt-8')}>Ota yhteyttä</Link></div>}</div></>;
}
