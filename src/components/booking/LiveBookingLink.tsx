'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {Arrow} from '@/components/ui/ButtonLink';
import {fetchBookingRead} from '@/lib/booking/preview';
let cached:{at:number;value:Promise<Set<string>>}|null=null;
function services(){
  if(!cached||Date.now()-cached.at>15000){
    const value=fetchBookingRead('/api/booking/services',{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw Error('Services unavailable');
      const body=await response.json() as {services:Array<{slug:string}>};
      return new Set(body.services.map(service=>service.slug));
    });
    cached={at:Date.now(),value};
  }
  return cached.value;
}
/** CMS descriptions are static; the ability to book always comes from live D1. */
export function LiveBookingLink({slug,title}:{slug:string;title:string}){
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    let active=true;
    const update=()=>{void services().then(slugs=>{if(active)setAvailable(slugs.has(slug));}).catch(()=>{if(active)setAvailable(false);});};
    update();const timer=setInterval(()=>{if(!document.hidden)update();},30000);
    return()=>{active=false;clearInterval(timer);};
  },[slug]);
  if(!available)return null;
  return <Link href={`/ajanvaraus?palvelu=${encodeURIComponent(slug)}`} className="group inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold text-pine sm:col-span-11 sm:col-start-2">
    <span className="link-underline">Varaa aika</span><Arrow className="group-hover:translate-x-1"/><span className="sr-only">: {title}</span>
  </Link>;
}
