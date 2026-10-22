"use client";
import {useEffect,useState} from 'react';
import {adminApi} from '@/lib/cloudflare/client';
type Status={configured:boolean;latest:{state:string;error_code:string|null;attempts:number;created_at:number;due_at:number}|null;active:{activated_at:number}|null;budget:{used:number;limit:number}};
const labels:Record<string,string>={pending:'Muutokset tallennettu. Julkaisu odottaa.',triggering:'Julkaisu käynnistyy.',building:'Uutta sivustoversiota valmistellaan.',verifying:'Uutta sivustoversiota tarkistetaan.',published:'Muutokset on julkaistu.',retry:'Julkaisu epäonnistui. Uusi yritys tehdään automaattisesti.',quota:'Julkaisu odottaa kuukausikiintiön vapautumista.',superseded:'Muutokset sisältyvät uudempaan julkaisuun.'};
const errors:Record<string,string>={build_failed:'Sivustoversion valmistelu epäonnistui.',build_timeout:'Sivustoversion valmistelu ei päättynyt määräajassa.',artifact_invalid:'Valmistuneen sivustoversion tarkistus epäonnistui.',provider_unavailable:'Julkaisupalveluun ei saatu yhteyttä.',hook_failed:'Julkaisun käynnistys epäonnistui.',provider_rate_limit:'Julkaisupalvelu rajoittaa pyyntöjä hetkellisesti.',monthly_budget:'Kuukauden julkaisubudjetti on käytetty.',provider_quota:'Julkaisupalvelun ilmainen kiintiö on käytetty.',code_version_mismatch:'Julkaisijan asetukset eivät vastaa sivustoversiota.'};
export function PublicationStatus(){
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(false);
  useEffect(()=>{let active=true;const load=()=>adminApi<Status>('/api/admin/publication').then(s=>{if(active){setStatus(s);setError(false);}}).catch(()=>{if(active)setError(true);});void load();const id=setInterval(()=>void load(),15_000);window.addEventListener('uradynamo:publication',load);return()=>{active=false;clearInterval(id);window.removeEventListener('uradynamo:publication',load);};},[]);
  if(error)return <p role="status" className="mb-5 text-sm">Julkaisun tilaa ei voitu hakea. Näkymä yrittää uudelleen automaattisesti.</p>;
  if(!status?.configured)return null;
  return <section aria-label="Sivuston julkaisu" className="mb-5 border-b border-line pb-4 text-sm"><p role="status">{status.latest?labels[status.latest.state]:'Ei odottavia sisältöjulkaisuja.'}</p>
    {status.latest?.error_code&&<p className="mt-1">{errors[status.latest.error_code] ?? 'Julkaisu ei onnistunut.'} Vanha julkaisu säilyy näkyvissä. Yrityksiä: {status.latest.attempts}.</p>}
    {status.latest&&['retry','quota'].includes(status.latest.state)&&<p className="mt-1">Seuraava automaattinen yritys aikaisintaan {new Date(status.latest.due_at).toLocaleString('fi-FI',{timeZone:'Europe/Helsinki'})}.</p>}
    {status.active&&<p className="mt-1 text-ink-soft">Viimeisin onnistunut julkaisu: {new Date(status.active.activated_at).toLocaleString('fi-FI',{timeZone:'Europe/Helsinki'})}.</p>}
    <p className="mt-1 text-ink-soft">Kuukauden julkaisuyritykset: {status.budget.used}/{status.budget.limit}.</p></section>;
}
