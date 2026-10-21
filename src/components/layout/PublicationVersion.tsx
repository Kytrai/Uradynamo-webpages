'use client';
import {useEffect} from 'react';
// Keep an open tab on one immutable HTML/RSC revision. APIs stay live.
export function PublicationVersion() {
  useEffect(()=>{
    const id=process.env.NEXT_PUBLIC_PUBLICATION_ID;
    if(!id)return;
    const original=window.fetch;
    const pinned:typeof window.fetch=(input,init)=>{
      const request=input instanceof Request?input:null;
      const url=new URL(request?request.url:String(input),location.href);
      const headers=new Headers(init?.headers??request?.headers);
      if(url.origin===location.origin&&headers.get('rsc')==='1'&&!/^\/(api|admin|media)(\/|$)/.test(url.pathname)){
        headers.set('X-Uradynamo-Publication',id);
        return original.call(window,input,{...init,headers});
      }
      return original.call(window,input,init);
    };
    window.fetch=pinned;
    return()=>{if(window.fetch===pinned)window.fetch=original;};
  },[]);
  return null;
}
