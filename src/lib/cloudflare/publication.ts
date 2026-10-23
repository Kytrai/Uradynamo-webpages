import { ApiError, first, sha256, type CloudflareEnv } from './types';

export const publicRoutes = ['/', '/palvelut', '/ura-ja-osaaminen', '/opetus-ja-koulutus', '/fysioterapia-ja-toimintakyky', '/liike-ja-hyvinvointi', '/uradynamo', '/yhteystiedot', '/ajanvaraus', '/tietosuoja', '/ajanvarausehdot'];
export type Publication = {sequence:number;id:string;code_sha:string;snapshot_json:string;state:string;created_at:number;due_at:number;started_at:number|null;deployment_url:string|null;attempts:number;error_code:string|null;updated_at:number};
const month = (now:number) => new Date(now).toISOString().slice(0,7);
const nextMonth = (now:number) => {const d=new Date(now);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)+60_000;};
export const publicationConfigured = (env:CloudflareEnv) => /^[a-f0-9]{40}$/.test(env.PUBLICATION_CODE_SHA ?? '');

/** Appended to the CMS transaction, after its conditional audit insert. No drafts or PII. */
export function publicationStatement(env:CloudflareEnv, now:number) {
  return env.DB.prepare(`INSERT INTO content_publications(id,code_sha,snapshot_json,created_at,due_at,updated_at)
    SELECT ?,?,json_object(
      'entries',(SELECT json_group_object(key,json(published_value)) FROM content_entries WHERE published_value IS NOT NULL),
      'media',(SELECT json_group_array(json_object('id',m.id,'object_key',m.object_key,'alt_text',m.alt_text,'width',m.width,'height',m.height,'focal_x',m.focal_x,'focal_y',m.focal_y)) FROM media m WHERE EXISTS(SELECT 1 FROM content_entries c,json_tree(c.published_value) j WHERE j.type='text' AND j.value='media:'||m.id)),
      'videos',(SELECT json_group_array(json_object('id',v.id,'object_key',v.object_key,'content_type',v.content_type,'width',v.width,'height',v.height)) FROM videos v WHERE v.status='ready' AND EXISTS(SELECT 1 FROM content_entries c,json_tree(c.published_value) j WHERE j.type='text' AND j.value='video:'||v.id))
    ),?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),env.PUBLICATION_CODE_SHA!,now,now+60_000,now);
}

export async function publicationStatus(env:CloudflareEnv) {
  if(!publicationConfigured(env))return {configured:false,enabled:false,latest:null,active:null,budget:{used:0,limit:budgetLimit(env)}};
  const rows=await env.DB.batch([
    env.DB.prepare('SELECT sequence,id,code_sha,state,created_at,due_at,started_at,deployment_url,attempts,error_code,updated_at FROM content_publications ORDER BY sequence DESC LIMIT 1'),
    env.DB.prepare('SELECT p.id,p.sequence,a.activated_at FROM publication_active a JOIN content_publications p ON p.sequence=a.sequence WHERE singleton=1'),
    env.DB.prepare('SELECT attempts FROM publication_budget WHERE month=?').bind(month(Date.now())),
  ]);
  const latest=(rows[0].results[0] as Omit<Publication,'snapshot_json'>|undefined)??null;
  const active=(rows[1].results[0] as {id:string;sequence:number;activated_at:number}|undefined)??null;
  const budget=rows[2].results[0] as {attempts:number}|undefined;
  return {configured:publicationConfigured(env),enabled:env.PUBLICATION_ENABLED==='1',latest,active,budget:{used:budget?.attempts ?? 0,limit:budgetLimit(env)}};
}
function budgetLimit(env:CloudflareEnv) { const n=Number(env.PUBLICATION_MONTHLY_BUDGET ?? 450);return Number.isInteger(n)&&n>0&&n<=500?n:450; }
function validDeployment(env:CloudflareEnv, value:string) {
  try {const u=new URL(value);return u.protocol==='https:' && u.hostname.endsWith(`.${env.PUBLICATION_PROJECT}.pages.dev`) && /^[a-f0-9]{8,32}$/.test(u.hostname.split('.')[0]) && u.pathname==='/' && !u.search && !u.username && !u.password && !u.port;}catch{return false;}
}
async function retry(env:CloudflareEnv, p:Pick<Publication,'id'|'attempts'>, error:string, now:number, quota=false) {
  const delay=Math.min(86_400_000,60_000*2**Math.min(p.attempts,10));
  await env.DB.prepare("UPDATE content_publications SET state=?,error_code=?,due_at=?,updated_at=? WHERE id=? AND state NOT IN ('published','superseded')")
    .bind(quota?'quota':p.attempts>=3?'failed':'retry',error,quota?nextMonth(now):now+delay,now,p.id).run();
}
export async function retryPublication(env:CloudflareEnv,id:string,now=Date.now()) {
  const result=await env.DB.prepare("UPDATE content_publications SET state='retry',attempts=0,due_at=?,error_code=NULL,updated_at=? WHERE id=? AND state='failed' AND COALESCE(error_code,'')!='code_version_mismatch'").bind(now+60_000,now,id).run();
  if(result.meta.changes!==1)throw new ApiError('publication_not_retryable',409);
  return {ok:true};
}
type Manifest={id:string;codeSha:string;snapshotDigest:string;routes:string[];files:Record<string,string>;signature:string};
async function signedManifest(env:CloudflareEnv,manifest:Manifest){
  if(!manifest||typeof manifest!=='object'||!/^[a-f0-9]{64}$/.test(manifest.signature??''))return false;
  const payload=JSON.stringify({id:manifest.id,codeSha:manifest.codeSha,snapshotDigest:manifest.snapshotDigest,routes:manifest.routes,files:manifest.files});
  const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(env.PUBLICATION_BUILD_SECRET!),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signature=Uint8Array.from(manifest.signature.match(/../g)!,byte=>parseInt(byte,16));
  return crypto.subtle.verify('HMAC',key,signature,enc.encode(payload));
}

type Verification={deployment_url:string;manifest_json:string;next_file:number};
async function verifyArtifactSlice(env:CloudflareEnv,busy:Omit<Publication,'snapshot_json'>,progress:Verification,now:number,fetcher:typeof fetch,count:number){
  // A durable compare-and-swap cursor makes redelivery and overlap harmless.
  const base=busy.deployment_url;if(!base||!validDeployment(env,base))throw new Error('artifact_invalid');
  const files=JSON.parse(progress.manifest_json) as [string,string][];
  const end=Math.min(files.length,progress.next_file+count);
  for(const [file,hash] of files.slice(progress.next_file,end)){
    const probe=await fetcher(`${base.replace(/\/$/,'')}/${file}`,{signal:AbortSignal.timeout(10_000),redirect:'manual'});
    if(!probe.ok)throw new Error('artifact_invalid');
    const text=await probe.text();if(!text||await sha256(text)!==hash)throw new Error('artifact_invalid');
  }
  const advanced=await env.DB.prepare('UPDATE publication_verifications SET next_file=? WHERE publication_id=? AND deployment_url=? AND next_file=?').bind(end,busy.id,busy.deployment_url,progress.next_file).run();
  if(advanced.meta.changes!==1)return;
  if(end<files.length){if(env.PUBLICATION_QUEUE)await env.PUBLICATION_QUEUE.send({publicationId:busy.id});return;}
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO publication_active(singleton,sequence,activated_at) VALUES(1,?,?)
      ON CONFLICT(singleton) DO UPDATE SET previous_sequence=publication_active.sequence,sequence=excluded.sequence,activated_at=excluded.activated_at WHERE publication_active.sequence<excluded.sequence`).bind(busy.sequence,now),
    env.DB.prepare("UPDATE content_publications SET state='published',error_code=NULL,updated_at=? WHERE id=?").bind(now,busy.id),
  ]);return;
}
/** Dedicated single-message consumer: one immutable file per invocation. */
export async function verifyPublicationMessage(env:CloudflareEnv,id:string,now=Date.now(),fetcher:typeof fetch=fetch){
  const busy=await first<Omit<Publication,'snapshot_json'>>(env.DB,"SELECT sequence,id,code_sha,state,created_at,due_at,started_at,deployment_url,attempts,error_code,updated_at FROM content_publications WHERE id=? AND state='verifying'",id);
  if(!busy)return;
  if(now-busy.updated_at>22*60_000)return retry(env,busy,'build_timeout',now);
  const progress=await first<Verification>(env.DB,'SELECT deployment_url,manifest_json,next_file FROM publication_verifications WHERE publication_id=?',id);
  if(!progress||progress.deployment_url!==busy.deployment_url)return;
  try{await verifyArtifactSlice(env,busy,progress,now,fetcher,1);}
  catch(error){if(error instanceof Error&&error.message==='artifact_invalid')await retry(env,busy,'artifact_invalid',now);else throw error;}
}

/** One bounded dispatcher tick. Never renders HTML or invokes Next. */
export async function dispatchPublication(env:CloudflareEnv,now=Date.now(),fetcher:typeof fetch=fetch) {
  if(!publicationConfigured(env)||!env.PUBLICATION_PROJECT||!env.PUBLICATION_HOOK||!env.PUBLICATION_BUILD_SECRET)return;
  const busy=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE state IN ('triggering','building','verifying') ORDER BY sequence LIMIT 1");
  if(busy) {
    const leaseStart=busy.state==='verifying'?busy.updated_at:(busy.started_at ?? busy.updated_at);
    if(now-leaseStart>22*60_000)return retry(env,busy,'build_timeout',now);
    try {
      if(busy.state==='verifying'&&busy.deployment_url) {
        if(!validDeployment(env,busy.deployment_url))throw new Error('artifact_invalid');
        const progress=await first<{deployment_url:string;manifest_json:string;next_file:number}>(env.DB,'SELECT deployment_url,manifest_json,next_file FROM publication_verifications WHERE publication_id=?',busy.id);
        if(!progress||progress.deployment_url!==busy.deployment_url) {
          const r=await fetcher(`${busy.deployment_url.replace(/\/$/,'')}/publication-manifest.json`,{signal:AbortSignal.timeout(10_000),redirect:'manual'});
          if(r.status===404||r.status>=500){await r.body?.cancel();return;}
          if(!r.ok)throw new Error('artifact_invalid');
          const manifest=await r.json() as Manifest;
          if(!await signedManifest(env,manifest)||manifest.id!==busy.id||manifest.codeSha!==busy.code_sha||manifest.snapshotDigest!==await sha256(busy.snapshot_json)||publicRoutes.some(p=>!manifest.routes?.includes(p)))throw new Error('artifact_invalid');
          const files=publicRoutes.flatMap(path=>['html.txt','rsc'].map(ext=>`_public/${path==='/'?'index':path.slice(1)}.${ext}`));
          if(files.some(file=>!/^[a-f0-9]{64}$/.test(manifest.files?.[file]??'')))throw new Error('artifact_invalid');
          await env.DB.prepare(`INSERT INTO publication_verifications(publication_id,deployment_url,manifest_json) VALUES(?,?,?)
            ON CONFLICT(publication_id) DO UPDATE SET deployment_url=excluded.deployment_url,manifest_json=excluded.manifest_json,next_file=0 WHERE publication_verifications.deployment_url!=excluded.deployment_url`).bind(busy.id,busy.deployment_url,JSON.stringify(files.map(file=>[file,manifest.files[file]]))).run();
          if(env.PUBLICATION_QUEUE)await env.PUBLICATION_QUEUE.send({publicationId:busy.id});
          return;
        }
        if(env.PUBLICATION_QUEUE){await env.PUBLICATION_QUEUE.send({publicationId:busy.id});return;}
        return await verifyArtifactSlice(env,busy,progress,now,fetcher,2);
      }
      // Build and verification each have a bounded 22-minute lease. Cursor
      // progress does not extend the verification lease indefinitely.
      if(now-leaseStart>22*60_000)return retry(env,busy,'build_timeout',now);
    }catch(e){
      if(e instanceof Error&&e.message==='artifact_invalid')await retry(env,busy,'artifact_invalid',now);
      else await env.DB.prepare("UPDATE content_publications SET error_code='artifact_unavailable' WHERE id=? AND state IN ('triggering','building','verifying')").bind(busy.id).run();
    }
    return;
  }
  const p=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE state IN ('pending','retry','quota') ORDER BY sequence DESC LIMIT 1");
  // Trailing-edge debounce: a newer not-yet-due revision postpones older work.
  if(!p||p.due_at>now)return;
  if(p.code_sha!==env.PUBLICATION_CODE_SHA){
    await env.DB.prepare("UPDATE content_publications SET state='failed',error_code='code_version_mismatch',updated_at=? WHERE id=? AND state IN ('pending','retry','quota')").bind(now,p.id).run();return;
  }
  // A conditional UPDATE is the distributed dispatcher lock. Reserving quota
  // and the lease happens in one D1 transaction, before the external side effect.
  const results=await env.DB.batch([
    env.DB.prepare('INSERT INTO publication_budget(month,attempts) VALUES(?,0) ON CONFLICT(month) DO NOTHING').bind(month(now)),
    env.DB.prepare(`UPDATE content_publications SET state='triggering',updated_at=?,started_at=NULL,deployment_url=NULL,attempts=attempts+1,error_code=NULL
      WHERE id=? AND state IN ('pending','retry','quota') AND NOT EXISTS(SELECT 1 FROM content_publications WHERE state IN ('triggering','building','verifying'))
      AND (SELECT attempts FROM publication_budget WHERE month=?)<?`).bind(now,p.id,month(now),budgetLimit(env)),
    env.DB.prepare('UPDATE publication_budget SET attempts=attempts+1 WHERE month=? AND changes()=1').bind(month(now)),
    env.DB.prepare("UPDATE content_publications SET state='superseded',updated_at=? WHERE sequence<? AND state IN ('pending','retry','quota') AND EXISTS(SELECT 1 FROM content_publications WHERE id=? AND state='triggering')").bind(now,p.sequence,p.id),
  ]);
  if(results[1].meta.changes!==1){
    const b=await first<{attempts:number}>(env.DB,'SELECT attempts FROM publication_budget WHERE month=?',month(now));
    if((b?.attempts ?? 0)>=budgetLimit(env))await retry(env,p,'monthly_budget',now,true);return;
  }
  await env.DB.prepare('DELETE FROM publication_verifications WHERE publication_id=?').bind(p.id).run();
  try {
    const hook=new URL(env.PUBLICATION_HOOK!);
    if(hook.protocol!=='https:'||hook.hostname!=='api.cloudflare.com'||!hook.pathname.startsWith('/client/v4/pages/webhooks/deploy_hooks/'))throw new Error('hook_invalid');
    const r=await fetcher(hook,{method:'POST',headers:{'User-Agent':'UraDynamo-Publisher/1.0'},signal:AbortSignal.timeout(15_000),redirect:'manual'});
    if(!r.ok) {
      // A provider 429 can be a short rate limit, not the monthly build limit.
      // Back off with the same bounded retry policy; our own monthly reservation
      // remains charged and will still prevent spending beyond the budget.
      if(r.status>=300&&r.status<400)await env.DB.prepare("UPDATE content_publications SET state='failed',error_code='hook_redirect_blocked',updated_at=? WHERE id=? AND state='triggering'").bind(now,p.id).run();
      else if(r.status===429)await retry(env,{...p,attempts:p.attempts+1},'provider_rate_limit',now);
      else if(r.status>=400&&r.status<500)await env.DB.prepare("UPDATE content_publications SET state='failed',error_code='hook_rejected',updated_at=? WHERE id=? AND state='triggering'").bind(now,p.id).run();
      else await env.DB.prepare("UPDATE content_publications SET error_code=? WHERE id=? AND state='triggering'").bind(`hook_uncertain_http_${r.status}`,p.id).run();
    }
  }catch{
    // A timed-out POST may already have started a build. Keep its lease so the
    // builder can still claim it; do not immediately spend another build.
    await env.DB.prepare("UPDATE content_publications SET error_code='hook_uncertain' WHERE id=? AND state='triggering'").bind(p.id).run();
  }
}

/** Build-only protocol. Constant-time secret comparison via WebCrypto digest. */
export async function buildPublicationApi(request:Request,env:CloudflareEnv):Promise<Response> {
  const provided=request.headers.get('authorization')?.replace(/^Bearer /,'') ?? '';
  if(!env.PUBLICATION_BUILD_SECRET||provided.length>512)throw new ApiError('unauthorized',401);
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(env.PUBLICATION_BUILD_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const signature=await crypto.subtle.sign('HMAC',key,enc.encode('publication-builder'));
  const candidate=await crypto.subtle.importKey('raw',enc.encode(provided||'missing'),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('HMAC',candidate,signature,enc.encode('publication-builder')))throw new ApiError('unauthorized',401);
  const path=new URL(request.url).pathname;
  if(request.method!=='POST')throw new ApiError('method_not_allowed',405);
  const body=await request.json() as {codeSha?:string;url?:string;id?:string;error?:string};
  const now=Date.now();
  if(path==='/api/publication/build/claim') {
    if(body.codeSha!==env.PUBLICATION_CODE_SHA||!body.url||!validDeployment(env,body.url))throw new ApiError('publication_mismatch',409);
    const p=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE state='triggering' AND code_sha=? ORDER BY sequence DESC LIMIT 1",body.codeSha);
    if(!p)throw new ApiError('no_publication',409);
    const result=await env.DB.prepare("UPDATE content_publications SET state='building',started_at=?,updated_at=?,deployment_url=? WHERE id=? AND state='triggering'").bind(now,now,body.url,p.id).run();
    if(result.meta.changes!==1)throw new ApiError('publication_claimed',409);
    return Response.json({id:p.id,codeSha:p.code_sha,snapshotJson:p.snapshot_json,snapshotDigest:await sha256(p.snapshot_json)},{headers:{'Cache-Control':'no-store'}});
  }
  const p=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE id=? AND state='building'",body.id ?? '');
  if(!p||body.codeSha!==p.code_sha||body.url!==p.deployment_url)throw new ApiError('publication_mismatch',409);
  if(path==='/api/publication/build/prepared')await env.DB.prepare("UPDATE content_publications SET state='verifying',updated_at=? WHERE id=? AND state='building'").bind(now,p.id).run();
  else if(path==='/api/publication/build/failed')await retry(env,p,'build_failed',now);
  else throw new ApiError('not_found',404);
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
}

export async function servePublication(request:Request,env:CloudflareEnv,fetcher:typeof fetch=fetch):Promise<Response|null> {
  if(env.PUBLICATION_ENABLED!=='1'||!['GET','HEAD'].includes(request.method))return null;
  const url=new URL(request.url),asset=/^\/_publication-assets\/([a-f0-9-]{36})(\/(?:_next\/static|images)\/[a-zA-Z0-9_./-]+)$/.exec(url.pathname);
  if(!asset&&!publicRoutes.includes(url.pathname))return null;
  const pinned=request.headers.get('x-uradynamo-publication');
  const revision=asset?.[1]??(pinned&&/^[a-f0-9-]{36}$/.test(pinned)?pinned:null);
  type Target={id:string;deployment_url:string|null};
  let p=revision?await first<Target>(env.DB,"SELECT id,deployment_url FROM content_publications WHERE id=? AND state='published'",revision):await first<Target>(env.DB,'SELECT p.id,p.deployment_url FROM publication_active a JOIN content_publications p ON p.sequence=a.sequence WHERE a.singleton=1');
  if(!p?.deployment_url||!validDeployment(env,p.deployment_url))return new Response('Publication unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  if(asset&&asset[2].split('/').some(s=>s==='..'))return new Response('Not found',{status:404});
  const rsc=request.headers.get('rsc')==='1';
  const path=asset?asset[2]:`/_public/${url.pathname==='/'?'index':url.pathname.slice(1)}.${rsc?'rsc':'html.txt'}`;
  const get=async(target:Target)=>{
    // workerd rejects redirect:'error'. Manual mode plus an explicit rejection
    // keeps immutable-origin requests from following or exposing redirects.
    const response=await fetcher(new URL(path,target.deployment_url!),{method:request.method,redirect:'manual',signal:AbortSignal.timeout(15_000)});
    if(response.status>=300&&response.status<400){await response.body?.cancel();return new Response(null,{status:502});}
    return response;
  };
  let r:Response;
  try {r=await get(p);}catch {r=new Response(null,{status:503});}
  if(r.status>=500&&!revision&&!rsc){
    const previous=await first<Target>(env.DB,'SELECT p.id,p.deployment_url FROM publication_active a JOIN content_publications p ON p.sequence=a.previous_sequence WHERE a.singleton=1');
    if(previous?.deployment_url&&validDeployment(env,previous.deployment_url)){
      try {const fallback=await get(previous);if(fallback.ok){await r.body?.cancel();r=fallback;p=previous;}}catch{/* keep visible failure */}
    }
  }
  // Never forward visitor cookies or cache authenticated API responses.
  const headers=new Headers({'Content-Type':asset?(r.headers.get('content-type')??'application/octet-stream'):(rsc?'text/x-component':'text/html; charset=utf-8'),
    'Cache-Control':asset?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate',
    'X-Uradynamo-Publication':p.id,
    Vary:'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, X-Uradynamo-Publication'});
  return new Response(r.body,{status:r.status,headers});
}
