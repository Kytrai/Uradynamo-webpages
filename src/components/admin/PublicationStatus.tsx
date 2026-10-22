'use client';
import {useEffect,useState} from 'react';
import {adminApi} from '@/lib/cloudflare/client';
import {Card} from './ui';
import {buttonClass} from '@/components/ui/ButtonLink';
type Job={id:string;sequence:number;state:string;created_at:number;error_code:string|null};
type Status={configured:boolean;enabled:boolean;latest:Job|null;active:{sequence:number;activated_at:number}|null;budget:{used:number;limit:number}};
const labels:Record<string,string>={pending:'Odottaa julkaisua',triggering:'Julkaisua käynnistetään',building:'Sivustoa valmistellaan',verifying:'Julkaisua tarkistetaan',published:'Julkaistu',superseded:'Yhdistetty uudempaan muutokseen',retry:'Automaattinen uusintayritys odottaa',quota:'Kuukauden julkaisukiintiö täynnä',failed:'Julkaisu epäonnistui'};
export function PublicationStatus(){
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [clock,setClock]=useState(0);
  useEffect(()=>{
    let active=true;
    const update=()=>{void adminApi<Status>('/api/admin/publications').then(s=>{if(active){setStatus(s);setClock(Date.now());setError('');}}).catch(()=>{if(active)setError('Julkaisun tilaa ei saatu. Tilaa yritetään hakea uudelleen.');});};
    update();const timer=setInterval(()=>{if(!document.hidden)update();},15000);
    return()=>{active=false;clearInterval(timer);};
  },[]);
  if(status&&!status.configured)return null;
  if(!status&&!error)return null;
  const latest=status?.latest;
  const pending=latest&&latest.sequence!==status?.active?.sequence;
  return <Card title="Sivuston julkaisu">
    <div role="status" aria-live="polite">
      {error?<p>{error}</p>:<>
        <p>{latest?labels[latest.state]??'Tila tarkistetaan':'Ei odottavia julkaisuja.'}</p>
        {latest?.error_code==='code_version_mismatch'&&<p className="mt-2">Sivuston versio on muuttunut. Julkaise sisältö uudelleen editorista.</p>}
        {pending&&<p className="mt-2">Muutokset on tallennettu. Aiempi toimiva sivustoversio pysyy näkyvissä, kunnes uusi julkaisu on tarkistettu.</p>}
        {latest&&<p className="mt-2 text-sm">Tallennettu versio {latest.sequence}. Julkinen versio {status?.active?.sequence??'ei vielä aktivoitu'}.</p>}
        {status?.active&&<p className="mt-2 text-sm">Viimeisin julkaisu: {new Intl.DateTimeFormat('fi-FI',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Helsinki'}).format(status.active.activated_at)}.</p>}
        {status&&<p className="mt-2 text-sm">Julkaisuyrityksiä jäljellä tässä kuussa: {Math.max(0,status.budget.limit-status.budget.used)}.</p>}
        {pending&&clock-latest.created_at>300000&&<p className="mt-2">Julkaisu viivästyy. Tallennetut muutokset ovat turvassa.</p>}
      </>}
    </div>
    {latest?.state==='failed'&&latest.error_code!=='code_version_mismatch'&&<button className={buttonClass('secondary','mt-4')} disabled={busy} onClick={()=>{
      setBusy(true);void adminApi('/api/admin/publications/retry',{id:latest.id}).then(()=>adminApi<Status>('/api/admin/publications')).then(setStatus).catch(()=>setError('Uusintayritystä ei voitu käynnistää.')).finally(()=>setBusy(false));
    }}>Yritä julkaisua uudelleen</button>}
  </Card>;
}
