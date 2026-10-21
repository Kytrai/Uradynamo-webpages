"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClass } from '@/components/ui/ButtonLink';
import { adminApi, setCsrfToken } from '@/lib/cloudflare/client';
import { getPageDefinition, pageDefinitions } from '@/lib/cms/pages';
import { images, type SiteImage } from '@/content/images';
import { FieldEditor } from './cms/FieldEditor';
import { mediaOption } from './cms/MediaPicker';
import { uploadImage, replaceImage, saveMediaDetails, uploadVideo, type UploadedMedia, type UploadedVideo } from './cms/upload';
import { videoOption } from './cms/VideosField';
import { inputClass, PageHeader, Card } from './ui';

type Booking = {id:string;service_name:string;customer_name:string;customer_email:string;customer_phone:string|null;starts_at:number;status:string;notes:string|null};
type Service = {id:string;slug:string;name:string;description:string;duration_minutes:number;active:number;heldBack?:boolean};
type Rule = {id:string;weekday:number;start_time:string;end_time:string};
type Exception = {id:string;date:string;kind:string;start_time:string|null;end_time:string|null;reason:string};
type Job = {id:string;event_type:string;status:string;attempts:number;last_error:string|null};
type Revision = {id:number;action:string;value:string;created_at:number};
const fmt = (instant:number) => new Intl.DateTimeFormat('fi-FI',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Helsinki'}).format(instant);
const btn = buttonClass('secondary','disabled:opacity-50');
const weekdays = ['Maanantai','Tiistai','Keskiviikko','Torstai','Perjantai','Lauantai','Sunnuntai'];
const builtinImageOptions = Object.entries(images as Record<string,SiteImage>).map(([key,image]) => ({ref:`builtin:${key}`,url:image.src,alt:image.alt,label:`Oletuskuva: ${image.alt}`}));
const emailLabels:Record<string,string> = {'booking-confirmation':'Varausvahvistus','booking-admin':'Ilmoitus uudesta varauksesta','booking-cancellation':'Peruutusilmoitus',contact:'Yhteydenotto','admin-login':'Kirjautumislinkki'};
const deliveryLabels:Record<string,string> = {pending:'Odottaa lähetystä',sending:'Lähetetään',sent:'Lähetetty',failed:'Lähetys epäonnistui',uncertain:'Lähetys pitää tarkistaa'};

export function CloudflareAdmin({section = 'overview',pageKey}: {section?:string;pageKey?:string}) {
  const [ready,setReady] = useState(false), [status,setStatus] = useState(''), [busy,setBusy] = useState(false);
  const [bookings,setBookings] = useState<Booking[]>([]), [filter,setFilter] = useState('upcoming'), [search,setSearch] = useState('');
  const [media,setMedia] = useState<UploadedMedia[]>([]), [allServices,setServices] = useState<Service[]>([]);
  const [videos,setVideos] = useState<UploadedVideo[]>([]);
  const [rules,setRules] = useState<Rule[]>([]), [exceptions,setExceptions] = useState<Exception[]>([]), [jobs,setJobs] = useState<Job[]>([]);
  const [content,setContent] = useState<Record<string,unknown>>({}), [version,setVersion] = useState(0), [revisions,setRevisions] = useState<Revision[]>([]);
  const [settings,setSettings] = useState({step:30,notice:720,horizon:60});
  const [clock,setClock] = useState(() => Date.now());
  const def = pageKey ? getPageDefinition(pageKey) : null;
  async function refresh() {
    const session = await adminApi<{csrf:string}>('/api/admin/session'); setCsrfToken(session.csrf);
    setClock(Date.now());
    if (section === 'overview' || section === 'bookings') {
      const [bookingData,serviceData,jobData] = await Promise.all([
        adminApi<{bookings:Booking[]}>(`/api/admin/bookings?filter=${filter}&search=${encodeURIComponent(search)}`),
        adminApi<{services:Service[]}>('/api/admin/services'),
        adminApi<{jobs:Job[]}>('/api/admin/outbox'),
      ]);
      setBookings(bookingData.bookings); setServices(serviceData.services); setJobs(jobData.jobs);
    }
    if (section === 'media' || section === 'content') setMedia((await adminApi<{media:UploadedMedia[]}>('/api/admin/media')).media);
    if (section === 'videos' || section === 'content') setVideos((await adminApi<{videos:UploadedVideo[]}>('/api/admin/videos')).videos);
    if (section === 'content' && pageKey) {
      const [value,history] = await Promise.all([
        adminApi<{content:Record<string,unknown>;version:number}>(`/api/admin/content?key=${encodeURIComponent(pageKey)}`),
        adminApi<{revisions:Revision[]}>(`/api/admin/content/revisions?key=${encodeURIComponent(pageKey)}`),
      ]);
      setContent(value.content); setVersion(value.version);
      setRevisions(history.revisions);
    }
    if (section === 'availability') { const value = await adminApi<{rules:Rule[];exceptions:Exception[]}>('/api/admin/availability'); setRules(value.rules); setExceptions(value.exceptions); }
    if (section === 'services') setServices((await adminApi<{services:Service[]}>('/api/admin/services')).services);
    if (section === 'settings') {
      const value = await adminApi<{slot_step_minutes:number;min_notice_minutes:number;max_days_ahead:number}>('/api/admin/settings');
      setSettings({step:value.slot_step_minutes,notice:value.min_notice_minutes,horizon:value.max_days_ahead});
    }
  }
  useEffect(() => { let active = true; void Promise.resolve().then(refresh).then(() => {if (active) setReady(true);}).catch(() => {if (active) setStatus('Tietojen lataus epäonnistui. Yritä uudelleen.');}); return () => {active = false;};
    // Data reloads only on route/filter changes; search is submitted explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[section,pageKey,filter]);
  async function run<T>(task:() => Promise<T>,message:string|((result:T)=>string) = 'Tallennettu.') {
    setBusy(true); setStatus('');
    try {const result=await task(); setStatus(typeof message==='function'?message(result):message); await refresh();} catch (error) {setStatus((error as Error).message);} finally {setBusy(false);}
  }
  if (!ready) return <div className="space-y-4" aria-busy={busy}>
    <p role="status">{status || 'Ladataan…'}</p>
    {status && <button className={btn} disabled={busy} onClick={() => {
      setBusy(true); setStatus('');
      void refresh().then(() => setReady(true))
        .catch(() => setStatus('Tietojen lataus epäonnistui. Yritä uudelleen.'))
        .finally(() => setBusy(false));
    }}>Yritä uudelleen</button>}
  </div>;
  return <div className="space-y-6">
    <PageHeader title={({overview:'Yleiskatsaus',bookings:'Varaukset',content:'Sisältö',media:'Kuvat',availability:'Aukioloajat ja poikkeukset',services:'Palvelut',settings:'Ajanvarauksen säännöt',videos:'Videot'} as Record<string,string>)[section] ?? 'Ylläpito'} />
    {status && <p role="status" className="break-words rounded-xl bg-paper-deep p-4">{status}</p>}
    {section === 'overview' && <><Card title="Tulevat varaukset"><p>{bookings.filter(b => b.status === 'confirmed').length} tulevaa varausta.</p><Link href="/admin/varaukset" className="underline">Avaa varaukset</Link></Card>
      <Card title="Sähköpostit"><p>Varaukset pysyvät voimassa myös lähetyshäiriön aikana. Odottavia viestejä yritetään lähettää uudelleen automaattisesti.</p><ul>{jobs.filter(j => j.status !== 'sent').map(j => <li key={j.id} className="break-words py-2">{emailLabels[j.event_type] ?? 'Sähköposti'}: {deliveryLabels[j.status] ?? 'Tarkista lähetys'} · {j.attempts} yritystä</li>)}</ul></Card>
      <Card title="Muokkaa sisältöä">{pageDefinitions.map(d => <Link key={d.key} href={`/admin/sisalto/${d.key}`} className="block py-2 underline">{d.label}</Link>)}</Card></>}
    {section === 'content' && def && <><Card title={def.label}>
      <p className="mb-6">Tallenna luonnos, tarkista esikatselu ja julkaise.</p>
      <div className="space-y-6">{Object.entries(def.fields).map(([key,field]) => <FieldEditor key={key} field={field} path={key} value={content[key]} onChange={value => setContent({...content,[key]:value})}
        ctx={{errors:{},imageOptions:[...builtinImageOptions,...media.map(mediaOption)],onMediaChanged:item => setMedia(list => [...list.filter(m => m.id !== item.id),item]),defaults:def.defaults,
          videoOptions:videos.map(videoOption),onVideoUploaded:item => setVideos(list => [...list.filter(v => v.id !== item.id),item])}} />)}</div>
      <div className="mt-8 flex flex-wrap gap-3"><button disabled={busy} className={btn} onClick={() => void run(async () => {
        const result = await adminApi<{version:number}>('/api/admin/content',{key:pageKey,content,version}); setVersion(result.version);
      },'Luonnos tallennettu.')}>Tallenna luonnos</button>
      <Link href={`/admin/esikatselu/${pageKey}`} target="_blank" className={btn}>Esikatsele tallennettua luonnosta</Link>
      <button disabled={busy} className={buttonClass('primary')} onClick={() => void run(async () => {
        const result=await adminApi<{version:number;publicationPending?:boolean}>('/api/admin/content',{key:pageKey,content,version,publish:true});
        setVersion(result.version);
        window.dispatchEvent(new Event('uradynamo:publication'));
        return result;
      },result=>result.publicationPending?'Sisältö tallennettu julkaistavaksi. Näet julkaisun tilan sivun yläosasta.':'Julkaistu.')}>Julkaise</button></div>
    </Card><Card title="Aiemmat versiot"><ul>{revisions.map(r => <li key={r.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 flex-1 basis-40 break-words">{fmt(r.created_at)} · {r.action}</span>
      <button className={`${btn} shrink-0`} onClick={() => {setContent(JSON.parse(r.value)); setStatus('Versio palautettu editoriin. Tallenna luonnos ja esikatsele ennen julkaisua.');}}>Palauta editoriin</button></li>)}</ul></Card></>}
    {section === 'bookings' && <><Card title="Varaukset"><div className="flex flex-wrap gap-3"><select aria-label="Varausten suodatus" className={inputClass} value={filter} onChange={e => setFilter(e.target.value)}><option value="upcoming">Tulevat</option><option value="past">Menneet</option><option value="all">Kaikki</option></select>
      <input aria-label="Hae nimellä tai sähköpostilla" className={inputClass} value={search} onChange={e => setSearch(e.target.value)} /><button className={btn} onClick={() => void run(refresh,'Haku päivitetty.')}>Hae</button></div>
      {bookings.length === 0 && <p className="mt-4">Ei hakuehtoja vastaavia varauksia.</p>}
      <ul className="divide-y divide-line">{bookings.map(b => <li key={b.id} className="min-w-0 py-4"><p className="break-words font-medium">{fmt(b.starts_at)} · {b.service_name} · {b.status === 'cancelled' ? 'Peruttu' : 'Vahvistettu'}</p>
        <p className="break-words">{b.customer_name} · {b.customer_email} {b.customer_phone}</p>{b.notes && <p className="break-words">{b.notes}</p>}
        {b.status === 'confirmed' && b.starts_at > clock && <button disabled={busy} className={btn} onClick={() => {if (window.confirm('Perutaanko varaus? Asiakkaalle lähetetään ilmoitus.')) void run(() => adminApi(`/api/admin/bookings/${b.id}/cancel`,{}),'Varaus peruttu. Ilmoitus on lähetysjonossa.');}}>Peru varaus</button>}</li>)}</ul>
    </Card><Card title="Lisää varaus"><form className="grid gap-4" onSubmit={e => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      void run(() => adminApi('/api/admin/bookings',{service:f.get('service'),date:f.get('date'),time:f.get('time'),name:f.get('name'),email:f.get('email'),phone:f.get('phone') || undefined,idempotencyKey:crypto.randomUUID()}),'Varaus vahvistettu.');
    }}><label>Palvelu<select name="service" className={inputClass}>{allServices.filter(s => s.active && !s.heldBack).map(s => <option key={s.id} value={s.slug}>{s.name}</option>)}</select></label>
      <label>Päivä<input name="date" type="date" required className={inputClass} /></label><label>Aika (Suomen aika)<input name="time" type="time" required className={inputClass} /></label>
      <label>Nimi<input name="name" required className={inputClass} /></label><label>Sähköposti<input name="email" type="email" required className={inputClass} /></label><label>Puhelin (valinnainen)<input name="phone" className={inputClass} /></label>
      <button disabled={busy} className={btn}>Vahvista varaus</button><p>Ajan täytyy olla aukioloaikojen sisällä ja vapaa.</p></form></Card></>}
    {section === 'media' && <><Card title="Lisää kuva"><input aria-label="Lataa kuva" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="block w-full min-w-0 max-w-full" onChange={e => {const file = e.target.files?.[0]; if (file) void run(() => uploadImage(file),'Kuva ladattu. Lisää kuva sivulle sisällön editorissa.');}} /></Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{media.map(item => <Card key={item.id} title={item.originalName}>
        {/* Admin previews use immutable same-origin R2 objects. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.url} alt={item.alt} className="mb-4 aspect-[4/3] w-full rounded-xl object-cover" />
        <label>Kuvan kuvaus<input className={inputClass} defaultValue={item.alt} onBlur={e => {if (e.target.value !== item.alt) void run(() => saveMediaDetails(item.id,{alt:e.target.value}));}} /></label>
        <label className="mt-4 block min-w-0">Vaihda kuva<input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full min-w-0 max-w-full" onChange={e => {const file = e.target.files?.[0]; if (file) void run(() => replaceImage(item.id,file),'Kuva vaihdettu.');}} /></label>
        <button disabled={busy} className={btn} onClick={() => {if (window.confirm('Poistetaanko käyttämätön kuva?')) void run(() => adminApi(`/api/admin/media/${item.id}`,{},'DELETE'),'Kuva poistettu.');}}>Poista käyttämätön kuva</button>
      </Card>)}</div></>}
    {section === 'availability' && <><Card title="Viikoittaiset aukioloajat"><ul>{rules.map(r => <li key={r.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 flex-1 basis-40 break-words">{weekdays[r.weekday - 1]} {r.start_time}–{r.end_time}</span><button className={`${btn} shrink-0`} onClick={() => void run(() => adminApi('/api/admin/availability',{id:r.id,delete:true,wholeDay:true}))}>Poista</button></li>)}</ul>
      <form className="mt-5 grid gap-3" onSubmit={e => {e.preventDefault();const f = new FormData(e.currentTarget);void run(() => adminApi('/api/admin/availability',{weekday:Number(f.get('weekday')),start:f.get('start'),end:f.get('end')}));}}>
        <select aria-label="Viikonpäivä" name="weekday" className={inputClass}>{weekdays.map((d,i) => <option key={d} value={i+1}>{d}</option>)}</select><input aria-label="Alkamisaika" name="start" type="time" required className={inputClass} /><input aria-label="Päättymisaika" name="end" type="time" required className={inputClass} /><button disabled={busy} className={btn}>Lisää aukioloaika</button></form>
    </Card><Card title="Lomat ja poikkeuspäivät"><ul>{exceptions.map(x => <li key={x.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 flex-1 basis-40 break-words">{x.date} · {x.kind === 'closed' ? 'Suljettu' : 'Auki'} {x.start_time}–{x.end_time} {x.reason}</span><button className={`${btn} shrink-0`} onClick={() => void run(() => adminApi('/api/admin/availability',{id:x.id,date:x.date,delete:true,wholeDay:true}))}>Poista esto/poikkeus</button></li>)}</ul>
      <form className="mt-5 grid gap-3" onSubmit={e => {e.preventDefault();const f = new FormData(e.currentTarget);void run(() => adminApi('/api/admin/availability',{date:f.get('date'),kind:f.get('kind'),start:f.get('start'),end:f.get('end'),wholeDay:f.get('wholeDay') === 'on',reason:f.get('reason')}));}}>
        <label>Päivä<input name="date" type="date" required className={inputClass} /></label><select aria-label="Poikkeuspäivän tyyppi" name="kind" className={inputClass}><option value="closed">Suljettu</option><option value="open">Lisää aukioloaika</option></select><label><input type="checkbox" name="wholeDay" /> Sulje koko päivä</label>
        <label>Alkamisaika<input name="start" type="time" className={inputClass} /></label><label>Päättymisaika<input name="end" type="time" className={inputClass} /></label><label>Selite<input name="reason" maxLength={200} className={inputClass} /></label><button disabled={busy} className={btn}>Lisää poikkeus</button></form>
    </Card></>}
    {section === 'services' && <Card title="Näin palvelu otetaan käyttöön"><ol className="list-decimal space-y-2 pl-5">
      <li>Avaa palvelun sivu kohdasta <strong>Sisältö</strong> (esim. Ura &amp; osaaminen) ja vaihda palvelun <strong>Tila</strong> arvoon <strong>Saatavilla</strong>. Valitse kohtaan <strong>Ajanvaraus</strong> oikea ajanvarauspalvelu ja paina <strong>Julkaise</strong>.</li>
      <li>Rastita alta saman palvelun kohta <strong>Ajanvarauksessa</strong> ja tallenna.</li></ol>
      <p className="mt-3 text-sm text-ink-soft">Tulossa- tai piilotettu-tilassa olevaa palvelua ei voi varata, vaikka ajanvaraus olisi päällä.</p></Card>}
    {section === 'services' && allServices.map(s => <Card key={s.id} title={s.name}><form className="grid gap-3" onSubmit={e => {e.preventDefault();const f = new FormData(e.currentTarget);void run(() => adminApi('/api/admin/services',{id:s.id,name:f.get('name'),description:f.get('description'),duration:Number(f.get('duration')),active:f.get('active') === 'on'}));}}>
      <label>Nimi<input name="name" defaultValue={s.name} required className={inputClass} /></label><label>Kuvaus<textarea name="description" defaultValue={s.description} className={inputClass} /></label><label>Kesto (minuuttia)<input name="duration" type="number" min={5} max={480} defaultValue={s.duration_minutes} className={inputClass} /></label><label><input name="active" type="checkbox" defaultChecked={!!s.active} /> Ajanvarauksessa</label>{s.heldBack && <p role="note" className="rounded-xl bg-paper-deep p-3 text-sm">Ei vielä varattavissa: palvelu on sivustolla tilassa Tulossa tai Piilotettu. Vaihda tila Saatavilla-tilaan palvelun sivulla ja julkaise.</p>}<button disabled={busy} className={btn}>Tallenna palvelu</button></form></Card>)}
    {section === 'settings' && <Card title="Ajanvarauksen säännöt"><form className="grid gap-4" onSubmit={e => {e.preventDefault();void run(() => adminApi('/api/admin/settings',settings));}}>
      <label>Aikaväli<select className={inputClass} value={settings.step} onChange={e => setSettings({...settings,step:Number(e.target.value)})}>{[5,10,15,20,30,60].map(n => <option key={n} value={n}>{n} minuuttia</option>)}</select></label>
      <label>Vähimmäisennakko (minuuttia)<input type="number" min={0} max={43200} value={settings.notice} onChange={e => setSettings({...settings,notice:Number(e.target.value)})} className={inputClass} /></label>
      <label>Varaushorisontti (päivää)<input type="number" min={1} max={365} value={settings.horizon} onChange={e => setSettings({...settings,horizon:Number(e.target.value)})} className={inputClass} /></label><p>Kaikki ajat näytetään Suomen ajassa (Europe/Helsinki).</p><button disabled={busy} className={btn}>Tallenna</button></form></Card>}
    {section === 'videos' && <Card title="Videot"><p>YouTube- ja Vimeo-linkit lisätään sivujen sisällön editorissa.</p>
      <input aria-label="Lataa video" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy} className="block w-full min-w-0 max-w-full" onChange={e => {const file = e.target.files?.[0];if (file) void run(() => uploadVideo(file),'Video ladattu. Lisää video sivulle sisällön editorissa.');}} />
      <ul>{videos.map(v => <li key={v.id} className="min-w-0 py-4"><video controls preload="metadata" src={v.url} className="max-h-60 w-full max-w-full rounded-xl" /><p className="break-words">{v.originalName}</p><button className={btn} onClick={() => {if (window.confirm('Poistetaanko käyttämätön video?')) void run(() => adminApi(`/api/admin/videos/${v.id}`,{},'DELETE'));}}>Poista</button></li>)}</ul></Card>}
  </div>;
}
