"use client";
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {adminApi,setCsrfToken} from '@/lib/cloudflare/client';
import {AdminShell} from './AdminShell';

/** The build artifact contains no identity or private data. Both the Worker
 * page gate and every API call independently check the live D1 session. */
export function AdminSessionShell({children,allowPasswordChange=false}:{children:React.ReactNode;allowPasswordChange?:boolean}){
  const pathname=usePathname();
  const [state,setState]=useState<{path:string;email:string;restricted:boolean}|null>(null);
  const [failed,setFailed]=useState<string|null>(null);
  useEffect(()=>{let active=true;
    void adminApi<{email:string;csrf:string;mustChangePassword:boolean}>('/api/admin/session').then(session=>{
      if(!active)return;
      if(session.mustChangePassword&&!allowPasswordChange){window.location.assign(new URL('/admin/tili',window.location.origin).href);return;}
      setCsrfToken(session.csrf);setState({path:pathname,email:session.email,restricted:session.mustChangePassword});
    }).catch(()=>{if(active)setFailed(pathname);});
    return()=>{active=false;};
  },[pathname,allowPasswordChange]);
  if(!state||state.path!==pathname)return <p role="status">{failed===pathname?'Ylläpitoa ei voitu ladata. Lataa sivu uudelleen.':'Ladataan ylläpitoa…'}</p>;
  return <AdminShell email={state.email} restricted={state.restricted}>{children}</AdminShell>;
}
