import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beforeAll,beforeEach,afterAll,afterEach,it,expect,vi} from 'vitest';
import {saveContent} from '@/lib/cloudflare/content';
import {getPageDefinition} from '@/lib/cms/pages';
import {dispatchPublication,buildPublicationApi,publicationStatus,servePublication,publicRoutes,type Publication} from '@/lib/cloudflare/publication';
import {first,type CloudflareEnv} from '@/lib/cloudflare/types';
let mf:Miniflare,env:CloudflareEnv;
const now=Date.UTC(2026,9,21,9),sha='a'.repeat(40),url='https://1234abcd.uradynamo-content-rc.pages.dev/';
const latest=()=>first<Publication>(env.DB,'SELECT * FROM content_publications ORDER BY sequence DESC LIMIT 1');
const publish=()=>saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,0,true,now);
const call=(action:string,body:object,secret=env.PUBLICATION_BUILD_SECRET)=>buildPublicationApi(new Request(`https://preview.example/api/publication/build/${action}`,{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({codeSha:sha,url,...body})}),env);
beforeAll(async()=>{
 mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-10-01',d1Databases:['DB']}));
 env={DB:await mf.getD1Database('DB') as unknown as D1Database,APP_BASE_URL:'https://preview.example',PUBLICATION_CODE_SHA:sha,PUBLICATION_PROJECT:'uradynamo-content-rc',PUBLICATION_HOOK:'https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/secret',PUBLICATION_BUILD_SECRET:'test-only-build-secret-long-enough',PUBLICATION_ENABLED:'1'} as CloudflareEnv;
 const dir=new URL('../../migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(n=>n.endsWith('.sql')).sort()){
  const sql=readFileSync(new URL(name,dir),'utf8').replace(/^--.*$/gm,'');
  for(const s of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s=>s.trim()))await env.DB.prepare(s.trim()+';').run();
 }
},60_000);
beforeEach(async()=>{vi.restoreAllMocks();vi.useFakeTimers({toFake:['Date'],shouldAdvanceTime:true});vi.setSystemTime(now);await env.DB.batch(['publication_active','content_publications','publication_budget','content_entries','content_revisions','audit_log'].map(t=>env.DB.prepare(`DELETE FROM ${t}`)));});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});afterAll(async()=>mf?.dispose());
it('atomically stores only published revisions; drafts and conflicts never create publication jobs',async()=>{
 await publish();const p=(await latest())!;expect(p.state).toBe('pending');expect(p.due_at).toBe(now+60_000);expect(JSON.parse(p.snapshot_json).entries.etusivu).toBeTruthy();
 await saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,1,false,now+1);
 expect((await latest())!.id).toBe(p.id);
 await expect(publish()).rejects.toMatchObject({code:'content_conflict'});expect((await latest())!.id).toBe(p.id);
});
it('rolls back the CMS publication when its durable job cannot be inserted',async()=>{
 await env.DB.prepare("CREATE TRIGGER publication_test_failure BEFORE INSERT ON content_publications BEGIN SELECT RAISE(ABORT,'test failure'); END").run();
 try{await expect(publish()).rejects.toThrow();expect(await first(env.DB,"SELECT * FROM content_entries WHERE key='etusivu'")).toBeNull();}finally{await env.DB.prepare('DROP TRIGGER publication_test_failure').run();}
});
it('debounces and coalesces revisions, and only one competing dispatcher reserves a build',async()=>{
 await publish();await saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,1,true,now+5_000);
 const fetcher=vi.fn(async()=>Response.json({success:true}));vi.stubGlobal('fetch',fetcher);
 await dispatchPublication(env,now+62_000);expect(fetcher).not.toHaveBeenCalled();
 await Promise.all([dispatchPublication(env,now+66_000),dispatchPublication(env,now+66_000)]);
 expect(fetcher).toHaveBeenCalledTimes(1);expect((await latest())!.state).toBe('triggering');
 expect((await first<{n:number}>(env.DB,"SELECT count(*) n FROM content_publications WHERE state='superseded'"))!.n).toBe(1);
 expect((await first<{attempts:number}>(env.DB,'SELECT attempts FROM publication_budget'))!.attempts).toBe(1);
});
it('rejects wrong credentials, code SHA, foreign deployment hosts and duplicate claims',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,now+61_000);
 await expect(call('claim',{},'wrong')).rejects.toMatchObject({status:401});
 await expect(call('claim',{codeSha:'b'.repeat(40)})).rejects.toMatchObject({status:409});
 await expect(call('claim',{url:'https://evil.example/'})).rejects.toMatchObject({status:409});
 const r=await call('claim',{}),b=await r.json();expect(b.snapshot.entries.etusivu).toBeTruthy();
 await expect(call('claim',{})).rejects.toMatchObject({status:409});
});
it('keeps the old version through build failure and retries automatically after backoff',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,now+61_000);
 const old=(await latest())!;await env.DB.prepare("UPDATE content_publications SET state='published',deployment_url=? WHERE id=?").bind(url,old.id).run();await env.DB.prepare('INSERT INTO publication_active VALUES(1,?,?)').bind(old.sequence,now).run();
 await saveContent(env,'etusivu',getPageDefinition('etusivu')!.defaults,1,true,now+120_000);await dispatchPublication(env,now+181_000);
 const job=await (await call('claim',{})).json();await call('failed',{id:job.id});
 let p=(await latest())!;expect(p.state).toBe('retry');expect((await publicationStatus(env)).active!.sequence).toBe(old.sequence);
 await dispatchPublication(env,p.due_at+1);p=(await latest())!;expect(p.state).toBe('triggering');expect(p.attempts).toBe(2);
});
it('activates only a completed deployment with matching manifest and HTML/RSC artifacts',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,now+61_000);
 const job=await (await call('claim',{})).json();await call('prepared',{id:job.id});
 const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
  const s=String(input);if(s.includes('api.cloudflare.com'))return Response.json({success:true,result:[{id:'deployment',url,latest_stage:{name:'deploy',status:'success'}}]});
  if(s.endsWith('publication-manifest.json'))return Response.json({id:job.id,codeSha:sha,routes:publicRoutes});
  return new Response('<html><h1>Snapshot</h1></html>');
 });vi.stubGlobal('fetch',fetcher);await dispatchPublication(env,Date.now());
 expect((await latest())!.state).toBe('published');expect((await publicationStatus(env)).active!.id).toBe(job.id);
 const served=await servePublication(new Request('https://preview.example/',{headers:{cookie:'private-session'}}),env);expect(served!.status).toBe(200);
 const options=fetcher.mock.calls.at(-1) as unknown[];expect(JSON.stringify(options)).not.toContain('private-session');
 expect(await servePublication(new Request('https://preview.example/api/booking/availability'),env)).toBeNull();
});
it('handles the build timeout and exhausted monthly budget without dropping the pending revision',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,now+61_000);
 await env.DB.prepare('UPDATE content_publications SET started_at=?').bind(now+61_000).run();await dispatchPublication(env,now+61_000+23*60_000);
 expect((await latest())!.error_code).toBe('build_timeout');
 const p=(await latest())!;await env.DB.prepare('UPDATE publication_budget SET attempts=450').run();await dispatchPublication(env,p.due_at+1);
 expect((await latest())!.state).toBe('quota');expect((await latest())!.error_code).toBe('monthly_budget');
 await dispatchPublication(env,(await latest())!.due_at+1);expect((await latest())!.state).toBe('triggering');
});
it('does not activate an incomplete deployment or a manifest for a different revision',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,now+61_000);
 const job=await (await call('claim',{})).json();await call('prepared',{id:job.id});
 vi.stubGlobal('fetch',vi.fn(async()=>new Response('not deployed',{status:404})));await dispatchPublication(env,Date.now());
 expect((await publicationStatus(env)).active).toBeNull();expect((await latest())!.state).toBe('verifying');
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({id:'wrong',codeSha:sha,routes:publicRoutes})));await dispatchPublication(env,Date.now());
 expect((await publicationStatus(env)).active).toBeNull();expect((await latest())!.error_code).toBe('artifact_invalid');
});
it('shows provider quota exhaustion and automatically resumes in the next budget month',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:false,errors:[{message:'Monthly build quota exhausted'}]},{status:429})));await dispatchPublication(env,now+61_000);
 const p=(await latest())!;expect(p.state).toBe('quota');expect(p.error_code).toBe('provider_quota');
 expect(p.due_at).toBeGreaterThan(Date.UTC(2026,10,1));
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true})));await dispatchPublication(env,p.due_at+1);
 expect((await latest())!.state).toBe('triggering');
});
it('retries a transient HTTP rate limit without waiting for a new month',async()=>{
 await publish();vi.stubGlobal('fetch',vi.fn(async()=>new Response('Too many requests',{status:429})));await dispatchPublication(env,now+61_000);
 const p=(await latest())!;expect(p.state).toBe('retry');expect(p.error_code).toBe('provider_rate_limit');expect(p.due_at).toBeLessThan(now+600_000);
});
it('uses workerd-supported manual redirects and never follows a redirected publication artifact',async()=>{
 const supported=(init?:RequestInit)=>expect(init?.redirect).toBe('manual');
 await publish();vi.stubGlobal('fetch',vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{supported(init);return Response.json({success:true});}));
 await dispatchPublication(env,now+61_000);expect((await latest())!.state).toBe('triggering');
 const job=await (await call('claim',{})).json();await call('prepared',{id:job.id});
 vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{supported(init);return String(input).endsWith('publication-manifest.json')?Response.json({id:job.id,codeSha:sha,routes:publicRoutes}):new Response('artifact');}));
 await dispatchPublication(env,Date.now());expect((await publicationStatus(env)).active!.id).toBe(job.id);
 vi.stubGlobal('fetch',vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{supported(init);return new Response(null,{status:302,headers:{Location:'https://foreign.example/'}});}));
 const response=await servePublication(new Request('https://preview.example/'),env);
 expect(response!.status).toBe(503);expect(response!.headers.has('location')).toBe(false);
});
