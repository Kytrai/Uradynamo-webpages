'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {BookingFlow,type BookingServiceOption} from './BookingFlow';
import {bookingTexts} from '@/content/booking';
import {buttonClass} from '@/components/ui/ButtonLink';
import {fetchBookingRead} from '@/lib/booking/preview';
export function LiveBooking() {
  const [data,setData]=useState<{services:BookingServiceOption[];initialService?:string}|null>(null);
  const [failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      const [configResponse,servicesResponse]=await Promise.all(['/api/config','/api/booking/services'].map(url=>fetchBookingRead(url,{cache:'no-store',signal:controller.signal})));
      if(!configResponse.ok||!servicesResponse.ok)throw new Error();
      const [config,result]=await Promise.all([configResponse.json(),servicesResponse.json()]);
      if(!config.bookingEnabled||!Array.isArray(result.services)||result.services.length===0)throw new Error();
      if(!controller.signal.aborted)setData({services:result.services,initialService:new URLSearchParams(location.search).get('palvelu')??undefined});
    })().catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return()=>controller.abort();
  },[attempt]);
  if(data)return <><p className="mb-8 text-lead text-ink-soft">{bookingTexts.lead}</p><BookingFlow {...data} /></>;
  if(!failed)return <p role="status">Ladataan ajanvarausta…</p>;
  return <div role="status" className="max-w-2xl rounded-[1.5rem] bg-paper-deep p-8 sm:p-10">
    <p className="text-lead">{bookingTexts.unavailable}</p>
    <button className={buttonClass('primary','mt-8')} onClick={()=>{setFailed(false);setAttempt(n=>n+1);}}>Yritä uudelleen</button>
    <Link href="/yhteystiedot" className={buttonClass('secondary','mt-8 ml-3')}>Ota yhteyttä</Link>
  </div>;
}
