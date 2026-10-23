import {readFileSync,readdirSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beforeAll,beforeEach,afterAll,afterEach,describe,it,expect,vi} from 'vitest';
import {saveContent} from '@/lib/cloudflare/content';
import {buildPublicationApi,dispatchPublication,verifyPublicationMessage,publicationStatus,publicRoutes,retryPublication,servePublication,type Publication} from '@/lib/cloudflare/publication';
import {getPageDefinition} from '@/lib/cms/pages';
import {first,query,sha256,type CloudflareEnv} from '@/lib/cloudflare/types';

const now=Date.parse('2026-10-21T08:00:00Z'),sha='a'.repeat(40);
const url='https://1234abcd.publisher-test.pages.dev';
let mf:Miniflare,env:CloudflareEnv;
beforeAll(async()=>{
 mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-10-01',d1Databases:['DB']}));
 env={DB:await mf.getD1Database('DB'),APP_BASE_URL:'https://app.example',PUBLICATION_CODE_SHA:sha,PUBLICATION_PROJECT:'publisher-test',PUBLICATION_HOOK:'https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/test-only',PUBLICATION_BUILD_SECRET:'builder-test-only',PUBLICATION_ENABLED:'1'} as unknown as CloudflareEnv;
 for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
  const sql=readFileSync(`migrations/${file}`,'utf8').replace(/^--.*$/gm,'');
  for(const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP|UPDATE)\b|$)/).filter(s=>s.trim()))await env.DB.prepare(statement).run();
 }
},60000);
afterAll(async()=>{await mf?.dispose();});
beforeEach(async()=>{
 await env.DB.batch(['publication_verifications','publication_active','content_publications','publication_budget','content_entries','content_revisions','audit_log'].map(t=>env.DB.prepare(`DELETE FROM ${t}`)));
 env.PUBLICATION_CODE_SHA=sha;env.PUBLICATION_ENABLED='1';delete env.PUBLICATION_MONTHLY_BUDGET;delete env.PUBLICATION_QUEUE;
});
afterEach(()=>vi.unstubAllGlobals());
const latest=()=>first<Publication>(env.DB,'SELECT * FROM content_publications ORDER BY sequence DESC LIMIT 1').then(p=>p!);
const publish=(version=0,time=now)=>saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,version,true,time);
const api=(action:string,body:unknown,secret='builder-test-only')=>buildPublicationApi(new Request(`https://app.example/api/publication/build/${action}`,{method:'POST',headers:{authorization:`Bearer ${secret}`,'content-type':'application/json'},body:JSON.stringify(body)}),env);
async function prepared(){
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>new Response('{}')));await dispatchPublication(env,now+61000);
 const p=await latest();await api('claim',{codeSha:sha,url});await api('prepared',{id:p.id,codeSha:sha,url});return latest();
}
async function verifyAll(){for(let i=0;i<12;i++)await dispatchPublication(env,now+120000);}
async function provider(p:Publication,options:{badSha?:boolean;badDigest?:boolean;missingRoute?:boolean;corrupt?:boolean;badSignature?:boolean;missingSignature?:boolean}={}){
 const files:Record<string,string>={};
 for(const route of publicRoutes)for(const ext of ['html.txt','rsc'])files[`_public/${route==='/'?'index':route.slice(1)}.${ext}`]=await sha256('public-artifact');
 return vi.fn(async(input:RequestInfo|URL)=>{
  const u=String(input);
  if(u.endsWith('publication-manifest.json')){
    const manifest={id:p.id,codeSha:options.badSha?'b'.repeat(40):sha,snapshotDigest:options.badDigest?'bad':await sha256(p.snapshot_json),routes:options.missingRoute?['/']:publicRoutes,files};
    const signature=options.missingSignature?undefined:options.badSignature?'0'.repeat(64):createHmac('sha256','builder-test-only').update(JSON.stringify(manifest)).digest('hex');
    return Response.json({...manifest,signature});
  }
  return new Response(options.corrupt?'corrupted':'public-artifact');
 });
}

describe('durable public publication, real local D1 transactions',()=>{
 it('enqueues an immutable public-only snapshot in the CMS transaction; drafts and conflicts enqueue nothing',async()=>{
  await publish();const p=await latest();expect(p.code_sha).toBe(sha);expect(p.state).toBe('pending');
  const snapshot=JSON.parse(p.snapshot_json);expect(Object.keys(snapshot)).toEqual(['entries','media','videos']);expect(snapshot.entries.etusivu).toEqual(getPageDefinition('etusivu')!.defaults);
  await saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,1,false,now+1);
  await expect(publish(1)).rejects.toMatchObject({code:'content_conflict'});
  expect(await query(env.DB,'SELECT id FROM content_publications')).toHaveLength(1);expect((await latest()).snapshot_json).toBe(p.snapshot_json);
  expect(p.snapshot_json).not.toMatch(/password_hash|customer_email|token_hash/);
 });
 it('leaves legacy unconfigured publications unchanged',async()=>{
  delete env.PUBLICATION_CODE_SHA;await publish();expect(await query(env.DB,'SELECT id FROM content_publications')).toHaveLength(0);expect((await publicationStatus(env)).configured).toBe(false);
 });
 it('coalesces to the newest revision after its own trailing debounce window',async()=>{
  await publish();const old=await latest();await publish(1,now+30000);const next=await latest();const fetcher=vi.fn(async()=>new Response('{}'));vi.stubGlobal('fetch',fetcher);
  await dispatchPublication(env,now+61000);expect(fetcher).not.toHaveBeenCalled();await dispatchPublication(env,now+91000);expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await latest()).id).toBe(next.id);expect((await first<Publication>(env.DB,'SELECT * FROM content_publications WHERE id=?',old.id))!.state).toBe('superseded');
 });
 it('reserves one hook and one quota slot across concurrent dispatchers',async()=>{
  await publish();const fetcher=vi.fn(async()=>new Response('{}'));vi.stubGlobal('fetch',fetcher);
  await Promise.all([dispatchPublication(env,now+61000),dispatchPublication(env,now+61000)]);
  expect(fetcher).toHaveBeenCalledTimes(1);expect((await latest()).attempts).toBe(1);
  expect(await first(env.DB,'SELECT attempts FROM publication_budget')).toEqual({attempts:1});
 });
 it('uses the injected platform fetch independently of Next global fetch patches',async()=>{
  await publish();const native=vi.fn(async()=>new Response('{}'));
  vi.stubGlobal('fetch',vi.fn(async()=>{throw Error('Next request context unavailable');}));
  await dispatchPublication(env,now+61000,native);expect(native).toHaveBeenCalledTimes(1);expect((await latest()).state).toBe('triggering');expect((await latest()).error_code).toBeNull();
 });
 it('does not immediately retrigger an ambiguous timed-out hook',async()=>{
  await publish();const fetcher=vi.fn(async()=>{throw Error('network');});vi.stubGlobal('fetch',fetcher);
  await dispatchPublication(env,now+61000);expect((await latest()).state).toBe('triggering');expect((await latest()).error_code).toBe('hook_uncertain');
  await dispatchPublication(env,now+120000);expect(fetcher).toHaveBeenCalledTimes(1);
  await dispatchPublication(env,now+24*60000);expect((await latest()).state).toBe('retry');
 });
 it('halts at the conservative monthly build budget without dropping the publication',async()=>{
  await publish();await env.DB.prepare('INSERT INTO publication_budget(month,attempts) VALUES(?,?)').bind('2026-10',450).run();const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  await dispatchPublication(env,now+61000);expect(fetcher).not.toHaveBeenCalled();expect((await latest()).state).toBe('quota');expect((await latest()).due_at).toBeGreaterThan(Date.parse('2026-11-01'));
 });
 it('caps automatic attempts and permits an explicit idempotent admin retry without resetting quota',async()=>{
  await publish();const p=await latest();await env.DB.prepare("UPDATE content_publications SET state='triggering',attempts=3,updated_at=? WHERE id=?").bind(now,p.id).run();
  await dispatchPublication(env,now+24*60000);expect((await latest()).state).toBe('failed');await retryPublication(env,p.id,now+25*60000);expect((await latest()).state).toBe('retry');await expect(retryPublication(env,p.id)).rejects.toMatchObject({code:'publication_not_retryable'});
 });
 it('fails a stale code revision permanently instead of polling or spending build quota',async()=>{
  await publish();env.PUBLICATION_CODE_SHA='b'.repeat(40);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  await dispatchPublication(env,now+61000);const p=await latest();expect(p.state).toBe('failed');expect(p.error_code).toBe('code_version_mismatch');expect(fetcher).not.toHaveBeenCalled();
  await expect(retryPublication(env,p.id)).rejects.toMatchObject({code:'publication_not_retryable'});
 });
 it('backs off a provider 429 without treating it as a whole-month outage',async()=>{
  await publish();vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:429})));
  await dispatchPublication(env,now+61000);const p=await latest();expect(p.state).toBe('retry');expect(p.error_code).toBe('provider_rate_limit');
  expect(p.due_at).toBe(now+61000+120000);expect(await first(env.DB,'SELECT attempts FROM publication_budget')).toEqual({attempts:1});
 });
 it('requires the builder secret, approved SHA and immutable project deployment URL',async()=>{
  await publish();vi.stubGlobal('fetch',vi.fn(async()=>new Response('{}')));await dispatchPublication(env,now+61000);
  await expect(api('claim',{codeSha:sha,url},'wrong')).rejects.toMatchObject({status:401});
  await expect(api('claim',{codeSha:'b'.repeat(40),url})).rejects.toMatchObject({status:409});
  await expect(api('claim',{codeSha:sha,url:'https://attacker.example'})).rejects.toMatchObject({status:409});
  const r=await api('claim',{codeSha:sha,url});const body=await r.json() as {snapshotJson:string;snapshotDigest:string};expect(body.snapshotDigest).toBe(await sha256(body.snapshotJson));
  await expect(api('claim',{codeSha:sha,url})).rejects.toMatchObject({status:409});
 });
 it('activates only after a signed public artifact and all HTML/RSC hashes verify, without account API access',async()=>{
  const p=await prepared(),fetcher=await provider(p);vi.stubGlobal('fetch',fetcher);await verifyAll();
  expect((await latest()).state).toBe('published');expect(await first(env.DB,'SELECT sequence FROM publication_active')).toEqual({sequence:p.sequence});
  expect(fetcher.mock.calls.every(call=>!String(call[0]).startsWith('https://api.cloudflare.com/'))).toBe(true);
 });
 for(const options of [{badSha:true},{badDigest:true},{missingRoute:true},{corrupt:true},{badSignature:true},{missingSignature:true}])it(`rejects invalid deployment ${JSON.stringify(options)} without activating it`,async()=>{
  const p=await prepared();vi.stubGlobal('fetch',await provider(p,options));await dispatchPublication(env,now+120000);if(options.corrupt)await dispatchPublication(env,now+120000);expect(await first(env.DB,'SELECT sequence FROM publication_active')).toBeNull();expect((await latest()).state).toBe('retry');
 });
 it('persists bounded verification progress and never activates a partially checked artifact',async()=>{
  const p=await prepared(),fetcher=await provider(p);vi.stubGlobal('fetch',fetcher);
  await dispatchPublication(env,now+120000);expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await first(env.DB,'SELECT next_file FROM publication_verifications')).toEqual({next_file:0});
  await dispatchPublication(env,now+180000);expect(fetcher).toHaveBeenCalledTimes(3);
  expect(await first(env.DB,'SELECT next_file FROM publication_verifications')).toEqual({next_file:2});
  expect(await first(env.DB,'SELECT sequence FROM publication_active')).toBeNull();
  await verifyAll();expect((await latest()).state).toBe('published');expect(fetcher).toHaveBeenCalledTimes(23);
 });
 it('uses single-file queue invocations with durable overlap protection and harmless redelivery',async()=>{
  const p=await prepared(),fetcher=await provider(p),send=vi.fn(async()=>{});vi.stubGlobal('fetch',fetcher);
  env.PUBLICATION_QUEUE={send} as unknown as NonNullable<CloudflareEnv['PUBLICATION_QUEUE']>;
  await dispatchPublication(env,now+120000);expect(send).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);
  await Promise.all([verifyPublicationMessage(env,p.id,now+120001),verifyPublicationMessage(env,p.id,now+120001)]);
  expect(await first(env.DB,'SELECT next_file FROM publication_verifications')).toEqual({next_file:1});expect(send).toHaveBeenCalledTimes(2);
  for(let i=1;i<22;i++)await verifyPublicationMessage(env,p.id,now+120002+i);
  expect((await latest()).state).toBe('published');expect(send).toHaveBeenCalledTimes(22);
  const count=fetcher.mock.calls.length;await verifyPublicationMessage(env,p.id,now+121000);expect(fetcher).toHaveBeenCalledTimes(count);
  // Recover a crash after the last cursor write but before pointer activation.
  await env.DB.batch([env.DB.prepare('DELETE FROM publication_active'),env.DB.prepare("UPDATE content_publications SET state='verifying' WHERE id=?").bind(p.id)]);
  await verifyPublicationMessage(env,p.id,now+122000);expect((await latest()).state).toBe('published');expect(fetcher).toHaveBeenCalledTimes(count);
  expect(await first(env.DB,'SELECT sequence FROM publication_active')).toEqual({sequence:p.sequence});
 });
 it('keeps the in-flight lease during public artifact outages',async()=>{
  await prepared();vi.stubGlobal('fetch',vi.fn(async()=>{throw Error('outage');}));await dispatchPublication(env,now+120000);expect((await latest()).state).toBe('verifying');expect((await latest()).error_code).toBe('artifact_unavailable');
 });
 it.each([404,503])('waits for Pages deployment propagation (%s) without spending another build',async status=>{
  await prepared();vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status})));await dispatchPublication(env,now+120000);
  const p=await latest();expect(p.state).toBe('verifying');expect(p.attempts).toBe(1);expect(await first(env.DB,'SELECT sequence FROM publication_active')).toBeNull();
 });
 it('never moves the active sequence backwards after a late deployment',async()=>{
  const p=await prepared();await env.DB.prepare("INSERT INTO content_publications(id,code_sha,snapshot_json,state,created_at,due_at,updated_at) VALUES(?,?,?,'published',?,?,?)").bind(crypto.randomUUID(),sha,p.snapshot_json,now,now,now).run();const newer=await latest();await env.DB.prepare('INSERT INTO publication_active VALUES(1,?,NULL,?)').bind(newer.sequence,now).run();
  vi.stubGlobal('fetch',await provider(p));await verifyAll();expect(await first(env.DB,'SELECT sequence FROM publication_active')).toEqual({sequence:newer.sequence});
 });
 it('serves static public artifacts without forwarding visitor cookies; private paths bypass it',async()=>{
  const p=await prepared();vi.stubGlobal('fetch',await provider(p));await verifyAll();const fetcher=vi.fn(async()=>new Response('static'));vi.stubGlobal('fetch',fetcher);
  const r=await servePublication(new Request('https://app.example/ura-ja-osaaminen',{headers:{cookie:'session=private',rsc:'1'}}),env);
  expect(await r!.text()).toBe('static');expect(r!.headers.get('content-type')).toBe('text/x-component');expect(fetcher).toHaveBeenCalledWith(new URL(url+'/_public/ura-ja-osaaminen.rsc'),expect.objectContaining({method:'GET',redirect:'manual'}));
  expect(await servePublication(new Request('https://app.example/api/booking/services'),env)).toBeNull();expect(await servePublication(new Request('https://app.example/admin'),env)).toBeNull();
 });
 it('fails closed rather than rendering SSR before the first activation',async()=>{
  expect((await servePublication(new Request('https://app.example/'),env))!.status).toBe(503);
 });
 it('retains the previous working page when the active artifact is unavailable',async()=>{
  const previous=await prepared();vi.stubGlobal('fetch',await provider(previous));await verifyAll();
  const id=crypto.randomUUID(),nextUrl='https://abcd1234.publisher-test.pages.dev';
  await env.DB.prepare("INSERT INTO content_publications(id,code_sha,snapshot_json,state,created_at,due_at,updated_at,deployment_url) VALUES(?,?,?,'published',?,?,?,?)").bind(id,sha,previous.snapshot_json,now,now,now,nextUrl).run();
  const current=await latest();await env.DB.prepare('UPDATE publication_active SET previous_sequence=sequence,sequence=?').bind(current.sequence).run();
  vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>new Response(String(input).startsWith(nextUrl)?'unavailable':'previous-working-page',{status:String(input).startsWith(nextUrl)?503:200})));
  const r=await servePublication(new Request('https://app.example/'),env);
  expect(await r!.text()).toBe('previous-working-page');expect(r!.headers.get('x-uradynamo-publication')).toBe(previous.id);
  const pinned=await servePublication(new Request('https://app.example/',{headers:{rsc:'1','x-uradynamo-publication':id}}),env);
  expect(pinned!.status).toBe(503);expect(pinned!.headers.get('x-uradynamo-publication')).toBe(id);
 });
});
