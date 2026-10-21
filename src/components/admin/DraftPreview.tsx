'use client';
import {useEffect,useState} from 'react';
import {adminApi} from '@/lib/cloudflare/client';
import {getPageDefinition,serviceKeys,type AboutContent,type ContactContent,type HomeContent,type ServiceContent,type ServicesIndexContent,type SettingsContent} from '@/lib/cms/pages';
import {serviceAreas} from '@/content/services';
import {images,type SiteImage} from '@/content/images';
import {SiteHeader} from '@/components/layout/SiteHeader';
import {SiteFooter} from '@/components/layout/SiteFooter';
import {HomeView} from '@/components/views/HomeView';
import {ServiceView} from '@/components/views/ServiceView';
import {ServicesIndexView} from '@/components/views/ServicesIndexView';
import {AboutView} from '@/components/views/AboutView';
import {ContactView} from '@/components/views/ContactView';
import {buttonClass} from '@/components/ui/ButtonLink';
type Media={id:string;url:string;alt:string;width:number;height:number;focalX:number;focalY:number};
type Video={id:string;url:string;mimeType:string;width:number|null;height:number|null};
type Snapshot={entries:Record<string,unknown>;media:Media[];videos:Video[]};
export function DraftPreview({pageKey}:{pageKey:string}){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    const keys=[...new Set(['asetukset',pageKey,...(pageKey==='etusivu'||pageKey==='asetukset'?['etusivu','uradynamo',...serviceKeys]:serviceKeys.includes(pageKey)||pageKey==='palvelut'?serviceKeys:pageKey==='uradynamo'?['etusivu']:[])])];
    void Promise.all([
      Promise.all(keys.map(async key=>[key,(await adminApi<{content:unknown}>(`/api/admin/content?key=${encodeURIComponent(key)}${key===pageKey?'':'&published=1'}`)).content] as const)),
      adminApi<{media:Media[]}>('/api/admin/media'),adminApi<{videos:Video[]}>('/api/admin/videos'),
    ]).then(([entries,media,videos])=>{if(active)setSnapshot({entries:Object.fromEntries(entries),media:media.media,videos:videos.videos});})
      .catch(()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[pageKey,attempt]);
  const def=getPageDefinition(pageKey);
  if(!def)return null;
  const banner=<div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-rose px-4 py-2 text-center text-sm font-semibold text-white">
    Esikatselu: {def.label} – luonnos, ei vielä julkaistu.<a href={`/admin/sisalto/${pageKey}`} className="underline">Takaisin muokkaukseen</a>
  </div>;
  if(!snapshot)return <>{banner}<main className="p-8"><p role="status">{failed?'Esikatselun lataus epäonnistui. Yritä uudelleen.':'Ladataan esikatselua…'}</p>
    {failed&&<button className={buttonClass('secondary','mt-4')} onClick={()=>{setFailed(false);setAttempt(n=>n+1);}}>Yritä uudelleen</button>}</main></>;
  const content=<T,>(key:string)=>snapshot.entries[key] as T;
  const settings=content<SettingsContent>('asetukset');
  const media=new Map(snapshot.media.map(item=>[item.id,item])),videos=new Map(snapshot.videos.map(item=>[item.id,item]));
  const img=(ref:string):SiteImage=>{
    if(ref.startsWith('builtin:'))return (images as Record<string,SiteImage>)[ref.slice(8)]??{src:'',alt:'',width:1600,height:1200};
    const item=media.get(ref.slice(6));return item?{src:item.url,alt:item.alt,width:item.width,height:item.height,position:`${item.focalX}% ${item.focalY}%`}:{src:'',alt:'',width:1600,height:1200};
  };
  const vid=(ref:string)=>{const item=videos.get(ref.slice(6));return item?{src:item.url,type:item.mimeType==='video/webm'?'video/webm' as const:'video/mp4' as const,width:item.width,height:item.height}:null;};
  const areas=serviceAreas.map(area=>({slug:area.slug,href:area.href,content:content<ServiceContent>(area.slug)}));
  let body:React.ReactNode;
  if(pageKey==='etusivu'||pageKey==='asetukset')body=<HomeView data={{home:content<HomeContent>('etusivu'),about:content<AboutContent>('uradynamo'),areas,img,vid}}/>;
  else if(serviceKeys.includes(pageKey)){
    const area=serviceAreas.find(item=>item.slug===pageKey)!;
    body=<ServiceView data={{area,content:content<ServiceContent>(pageKey),others:areas.filter(item=>item.slug!==pageKey).map(item=>({slug:item.slug,href:item.href,title:item.content.title})),bookable:new Set(),img,vid}}/>;
  }else if(pageKey==='palvelut')body=<ServicesIndexView data={{page:content<ServicesIndexContent>('palvelut'),areas,img}}/>;
  else if(pageKey==='uradynamo')body=<AboutView data={{about:content<AboutContent>('uradynamo'),home:content<HomeContent>('etusivu'),img,vid}}/>;
  else body=<ContactView data={{contact:content<ContactContent>('yhteystiedot'),settings}}/>;
  return <>{banner}<SiteHeader instagram={settings.social.instagram}/><main id="main" tabIndex={-1} className="flex-1 focus:outline-none">{body}</main><SiteFooter settings={settings}/></>;
}
