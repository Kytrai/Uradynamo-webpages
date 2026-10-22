'use client';
import {useEffect,useState} from 'react';
import {AdminShell} from './AdminShell';
import {adminApi,setCsrfToken} from '@/lib/cloudflare/client';
import {buttonClass} from '@/components/ui/ButtonLink';
type Session={email:string;csrf:string;mustChangePassword:boolean};
/** No personal data in prerendered HTML. Worker and APIs enforce live sessions. */
export function AdminSessionShell({children,allowPasswordChange=false}:{children:React.ReactNode;allowPasswordChange?:boolean}){
  const [session,setSession]=useState<Session|null>(null),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    void adminApi<Session>('/api/admin/session').then(value=>{
      if(!active)return;
      // Reset client router state when enforcing a credential change.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if(value.mustChangePassword&&!allowPasswordChange){location.assign('/admin/tili');return;}
      setCsrfToken(value.csrf);setSession(value);
    }).catch(()=>{if(active)setError(true);});
    return()=>{active=false;};
  },[allowPasswordChange,attempt]);
  // Keep the navigation mounted while session data loads so early keyboard
  // focus is retained. Personal data and child API views still wait for auth.
  if(!session)return <AdminShell email="" restricted={allowPasswordChange}><p role="status">{error?'Ylläpidon lataus epäonnistui. Yritä uudelleen.':'Ladataan ylläpitoa…'}</p>
    {error&&<button className={buttonClass('secondary','mt-4')} onClick={()=>{setError(false);setAttempt(n=>n+1);}}>Yritä uudelleen</button>}</AdminShell>;
  return <AdminShell email={session.email} restricted={session.mustChangePassword}>{children}</AdminShell>;
}
