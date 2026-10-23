"use client";
import {useEffect,useState} from 'react';
import {adminApi} from '@/lib/cloudflare/client';
import {getPageDefinition,pageDefinitions,serviceKeys} from '@/lib/cms/pages';
import type {HomeContent,AboutContent,ServiceContent,ServicesIndexContent,ContactContent,SettingsContent} from '@/lib/cms/pages';
import {images,type SiteImage} from '@/content/images';
import {serviceAreas} from '@/content/services';
import type {ImageResolver,VideoResolver} from '@/lib/cms/public';
import type {UploadedMedia,UploadedVideo} from './cms/upload';
import {HomeView} from '@/components/views/HomeView';
import {AboutView} from '@/components/views/AboutView';
import {ContactView} from '@/components/views/ContactView';
import {ServiceView} from '@/components/views/ServiceView';
import {ServicesIndexView} from '@/components/views/ServicesIndexView';
import {SiteHeader} from '@/components/layout/SiteHeader';
import {SiteFooter} from '@/components/layout/SiteFooter';
import {JsonLd} from '@/components/seo/JsonLd';
import {organizationSchema} from '@/lib/seo';

type Preview = {entries:Record<string,unknown>;media:UploadedMedia[];videos:UploadedVideo[];bookable:string[]};

/** No draft is embedded at build time. Each API independently checks a live
 * session, and only the selected page uses a draft, matching the public views. */
export function AdminDraftPreview({pageKey}:{pageKey:string}) {
  const [loaded,setLoaded]=useState<{key:string;data:Preview}|null>(null);
  const [failed,setFailed]=useState<string|null>(null);
  useEffect(()=>{let active=true;
    void Promise.all([
      Promise.all(pageDefinitions.map(async def=>{
        const result=await adminApi<{content:unknown}>(`/api/admin/content?key=${encodeURIComponent(def.key)}${def.key===pageKey?'':'&mode=published'}`);
        return [def.key,result.content] as const;
      })),
      adminApi<{media:UploadedMedia[]}>('/api/admin/media'),
      adminApi<{videos:UploadedVideo[]}>('/api/admin/videos'),
      adminApi<{services:{slug:string}[]}>('/api/booking/services'),
    ]).then(([entries,media,videos,services])=>{
      if(active)setLoaded({key:pageKey,data:{entries:Object.fromEntries(entries),media:media.media,videos:videos.videos,bookable:services.services.map(s=>s.slug)}});
    }).catch(()=>{if(active)setFailed(pageKey);});
    return()=>{active=false;};
  },[pageKey]);
  const def=getPageDefinition(pageKey)!;
  if(!loaded||loaded.key!==pageKey)return <p role="status">{failed===pageKey?'Esikatselua ei voitu ladata. Lataa sivu uudelleen.':'Ladataan esikatselua…'}</p>;
  const {entries,media,videos,bookable}=loaded.data;
  const missing:SiteImage={src:'',alt:'',width:1600,height:1200};
  const uploaded=new Map(media.map(item=>[item.id,item]));
  const img:ImageResolver=ref=>{
    if(ref.startsWith('builtin:'))return (images as Record<string,SiteImage>)[ref.slice(8)]??missing;
    const item=uploaded.get(ref.slice(6));
    return item?{src:item.url,alt:item.alt,width:item.width,height:item.height,position:`${item.focalX}% ${item.focalY}%`}:missing;
  };
  const uploadedVideos=new Map(videos.map(item=>[`video:${item.id}`,item]));
  const vid:VideoResolver=ref=>{
    const item=uploadedVideos.get(ref);
    return item?{src:item.url,type:item.mimeType==='video/webm'?'video/webm':'video/mp4',width:item.width,height:item.height}:null;
  };
  const home=entries.etusivu as HomeContent,about=entries.uradynamo as AboutContent,settings=entries.asetukset as SettingsContent;
  const areas=serviceAreas.map(area=>({slug:area.slug,href:area.href,content:entries[area.slug] as ServiceContent}));
  let body:React.ReactNode;
  if(pageKey==='etusivu'||pageKey==='asetukset')body=<HomeView data={{home,about,areas,img,vid}}/>;
  else if(serviceKeys.includes(pageKey)){
    const index=serviceAreas.findIndex(area=>area.slug===pageKey);
    body=<ServiceView data={{area:serviceAreas[index],content:entries[pageKey] as ServiceContent,
      others:areas.filter(area=>area.slug!==pageKey).map(area=>({slug:area.slug,href:area.href,title:area.content.title})),bookable:new Set(bookable),img,vid}}/>;
  }else if(pageKey==='palvelut')body=<ServicesIndexView data={{page:entries.palvelut as ServicesIndexContent,areas,img}}/>;
  else if(pageKey==='uradynamo')body=<AboutView data={{about,home,img,vid}}/>;
  else body=<ContactView data={{contact:entries.yhteystiedot as ContactContent,settings}}/>;
  return <>
    <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-rose px-4 py-2 text-center text-sm font-semibold text-white">
      Esikatselu: {def.label} – luonnos, ei vielä julkaistu.
      <a href={`/admin/sisalto/${pageKey}`} className="underline">Takaisin muokkaukseen</a>
    </div>
    <SiteHeader instagram={settings.social.instagram}/>
    <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">{body}</main>
    <SiteFooter settings={settings}/><JsonLd data={organizationSchema(settings)}/>
  </>;
}
