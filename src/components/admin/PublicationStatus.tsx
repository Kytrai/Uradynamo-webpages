"use client";
import {useEffect,useState} from 'react';
import {adminApi} from '@/lib/cloudflare/client';
type Status={configured:boolean;latest:{state:string;error_code:string|null;attempts:number;created_at:number;due_at:number}|null;active:{activated_at:number}|null;budget:{used:number;limit:number}};
const labels:Record<string,string>={pending:'Muutokset tallennettu. Julkaisu odottaa.',triggering:'Julkaisu käynnistyy.',building:'Uutta sivustoversiota valmistellaan.',verifying:'Uutta sivustoversiota tarkistetaan.',published:'Muutokset on julkaistu.',retry:'Julkaisu epäonnistui. Uusi yritys tehdään automaattisesti.',quota:'Julkaisu odottaa kuukausikiintiön vapautumista.',superseded:'Muutokset sisältyvät uudempaan julkaisuun.'};
export function PublicationStatus(){
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(false);
  useEffect(()=>{let active=true;const load=()=>adminApi<Status>('/api/admin/publication').then(s=>{if(active){setStatus(s);setError(false);}}).catch(()=>{if(active)setError(true);});void load();const id=setInterval(()=>void load(),15_000);return()=>{active=false;clearInterval(id);};},[]);
  if(error)return <p role="status" className="mb-5 text-sm">Julkaisun tilaa ei voitu hakea. Näkymä yrittää uudelleen automaattisesti.</p>;
  if(!status?.configured)return null;
  return <section aria-label="Sivuston julkaisu" className="mb-5 border-b border-line pb-4 text-sm"><p role="status">{status.latest?labels[status.latest.state]:'Ei odottavia sisältöjulkaisuja.'}</p>
    {status.latest?.error_code&&<p className="mt-1">Vanha julkaisu säilyy näkyvissä. Virhe: {status.latest.error_code}. Yrityksiä: {status.latest.attempts}.</p>}
    {status.active&&<p className="mt-1 text-ink-soft">Viimeisin onnistunut julkaisu: {new Date(status.active.activated_at).toLocaleString('fi-FI',{timeZone:'Europe/Helsinki'})}.</p>}
    <p className="mt-1 text-ink-soft">Kuukauden julkaisuyritykset: {status.budget.used}/{status.budget.limit}.</p></section>;
}
