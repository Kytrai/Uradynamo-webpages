import { ApiError, first, type CloudflareEnv } from './types';
import {jsonBody} from './security';

export const publicRoutes = ['/', '/palvelut', '/ura-ja-osaaminen', '/opetus-ja-koulutus', '/fysioterapia-ja-toimintakyky', '/liike-ja-hyvinvointi', '/uradynamo', '/yhteystiedot', '/ajanvaraus', '/tietosuoja', '/ajanvarausehdot'];
export type Publication = {sequence:number;id:string;code_sha:string;snapshot_json:string;state:string;created_at:number;due_at:number;started_at:number|null;deployment_url:string|null;attempts:number;error_code:string|null;updated_at:number};
const month = (now:number) => new Date(now).toISOString().slice(0,7);
const metadataColumns='sequence,id,code_sha,state,created_at,due_at,started_at,deployment_url,attempts,error_code,updated_at';
const nextMonth = (now:number) => {const d=new Date(now);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)+60_000;};
export const publicationConfigured = (env:CloudflareEnv) => /^[a-f0-9]{40}$/.test(env.PUBLICATION_CODE_SHA ?? '');

/** Appended to the CMS transaction, after its conditional audit insert. No drafts or PII. */
export function publicationStatement(env:CloudflareEnv, now:number) {
  return env.DB.prepare(`INSERT INTO content_publications(id,code_sha,snapshot_json,created_at,due_at,updated_at)
    SELECT ?,?,json_object(
      'entries',(SELECT json_group_object(key,json(published_value)) FROM content_entries WHERE published_value IS NOT NULL),
      'media',(SELECT json_group_array(json_object('id',id,'object_key',object_key,'alt_text',alt_text,'width',width,'height',height,'focal_x',focal_x,'focal_y',focal_y)) FROM media),
      'videos',(SELECT json_group_array(json_object('id',id,'object_key',object_key,'content_type',content_type,'width',width,'height',height)) FROM videos WHERE status='ready')
    ),?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),env.PUBLICATION_CODE_SHA!,now,now+60_000,now);
}

export async function publicationStatus(env:CloudflareEnv) {
  const latest=await first<Omit<Publication,'snapshot_json'>>(env.DB,'SELECT sequence,id,code_sha,state,created_at,due_at,started_at,deployment_url,attempts,error_code,updated_at FROM content_publications ORDER BY sequence DESC LIMIT 1');
  const active=await first<{id:string;sequence:number;activated_at:number}>(env.DB,'SELECT p.id,p.sequence,a.activated_at FROM publication_active a JOIN content_publications p ON p.sequence=a.sequence WHERE singleton=1');
  const budget=await first<{attempts:number}>(env.DB,'SELECT attempts FROM publication_budget WHERE month=?',month(Date.now()));
  return {configured:publicationConfigured(env),enabled:env.PUBLICATION_ENABLED==='1',latest,active,budget:{used:budget?.attempts ?? 0,limit:budgetLimit(env)}};
}
function budgetLimit(env:CloudflareEnv) { const n=Number(env.PUBLICATION_MONTHLY_BUDGET ?? 450);return Number.isInteger(n)&&n>0&&n<=500?n:450; }
function validDeployment(env:CloudflareEnv, value:string) {
  try {const u=new URL(value);return u.protocol==='https:' && u.hostname.endsWith(`.${env.PUBLICATION_PROJECT}.pages.dev`) && /^[a-f0-9]{8,32}$/.test(u.hostname.split('.')[0]) && u.pathname==='/' && !u.search && !u.username && !u.password && !u.port;}catch{return false;}
}
async function retry(env:CloudflareEnv, p:Publication, error:string, now:number, quota=false) {
  const delay=Math.min(86_400_000,60_000*2**Math.min(p.attempts,10));
  await env.DB.prepare("UPDATE content_publications SET state=?,error_code=?,due_at=?,updated_at=? WHERE id=? AND state NOT IN ('published','superseded')")
    .bind(quota?'quota':'retry',error,quota?nextMonth(now):now+delay,now,p.id).run();
}
/** One bounded dispatcher tick. Never renders HTML or invokes Next. */
export async function dispatchPublication(env:CloudflareEnv,now=Date.now()) {
  if(!publicationConfigured(env)||!env.PUBLICATION_PROJECT||!env.PUBLICATION_HOOK||!env.PUBLICATION_BUILD_SECRET)return;
  const busy=await first<Publication>(env.DB,`SELECT ${metadataColumns} FROM content_publications WHERE state IN ('triggering','building','verifying') ORDER BY sequence LIMIT 1`);
  if(busy) {
    try {
      if(busy.deployment_url) {
        // A successful build callback alone never activates a release. Only
        // artifacts actually served at the immutable Pages deployment can do so.
        // No long-lived Cloudflare account API token is stored in the Worker.
        if(busy.state==='verifying') {
          const r=await fetch(`${busy.deployment_url!.replace(/\/$/,'')}/publication-manifest.json`,{signal:AbortSignal.timeout(10_000),redirect:'manual'});
          if(!r.ok){await r.body?.cancel();if(now-(busy.started_at ?? busy.updated_at)>22*60_000)await retry(env,busy,'build_timeout',now);return;}
          const manifest=await r.json() as {id:string;codeSha:string;routes:string[]};
          if(manifest.id!==busy.id||manifest.codeSha!==busy.code_sha||publicRoutes.some(p=>!manifest.routes?.includes(p)))throw new Error('artifact_invalid');
          // Probe HTML and RSC before the atomic pointer switch. The builder also
          // checks every route; these independent probes catch empty deploys.
          for(const ext of ['html','rsc']) {
            const probe=await fetch(`${busy.deployment_url!.replace(/\/$/,'')}/_public/index.${ext}.bin`,{signal:AbortSignal.timeout(10_000),redirect:'manual'});
            if(!probe.ok)throw new Error('artifact_invalid');await probe.body?.cancel();
          }
          await env.DB.batch([
            env.DB.prepare(`INSERT INTO publication_active(singleton,sequence,activated_at) VALUES(1,?,?)
              ON CONFLICT(singleton) DO UPDATE SET sequence=excluded.sequence,activated_at=excluded.activated_at WHERE publication_active.sequence<excluded.sequence`).bind(busy.sequence,now),
            env.DB.prepare("UPDATE content_publications SET state='published',error_code=NULL,updated_at=? WHERE id=?").bind(now,busy.id),
          ]);return;
        }
      }
      // The 20-minute build limit starts when the builder claims its job. Allow
      // two minutes for deployment after build; queued hook startup has a lease.
      if(now-(busy.started_at ?? busy.updated_at)>22*60_000)return retry(env,busy,'build_timeout',now);
    }catch(e){
      if(e instanceof Error&&e.message==='artifact_invalid')await retry(env,busy,'artifact_invalid',now);
      else if(now-(busy.started_at ?? busy.updated_at)>22*60_000)await retry(env,busy,'provider_unavailable',now);
      else await env.DB.prepare("UPDATE content_publications SET error_code='provider_unavailable' WHERE id=?").bind(busy.id).run();
    }
    return;
  }
  const p=await first<Publication>(env.DB,`SELECT ${metadataColumns} FROM content_publications WHERE state IN ('pending','retry','quota') ORDER BY sequence DESC LIMIT 1`);
  if(!p||p.due_at>now)return;
  if(p.code_sha!==env.PUBLICATION_CODE_SHA)return retry(env,p,'code_version_mismatch',now);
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
  try {
    const hook=new URL(env.PUBLICATION_HOOK!);
    if(hook.protocol!=='https:'||hook.hostname!=='api.cloudflare.com'||!hook.pathname.startsWith('/client/v4/pages/webhooks/deploy_hooks/'))throw new Error('hook_invalid');
    const r=await fetch(hook,{method:'POST',signal:AbortSignal.timeout(15_000),redirect:'manual'});
    const raw=await r.text();
    let result:{success?:boolean;errors?:Array<{code?:number;message?:string}>}|undefined;
    try{result=JSON.parse(raw);}catch{/* Non-JSON error responses are also retryable. */}
    if(!r.ok||result?.success===false){
      // Operational metadata only: never log the hook URL, secret, provider
      // message/body or CMS snapshot. This distinguishes HTTP rejection from a
      // network failure without exposing the deploy capability.
      console.warn('publication_hook_rejected',{status:r.status,codes:result?.errors?.map(e=>e.code).filter(c=>typeof c==='number') ?? []});
      const messages=result?.errors?.map(e=>e.message ?? '').join(' ') ?? raw;
      const quota=/(?:monthly|month|build).*(?:limit|quota)|(?:quota|limit).*build/i.test(messages);
      await retry(env,p,quota?'provider_quota':r.status===429?'provider_rate_limit':'hook_failed',now,quota);
    }
  }catch(error){console.warn('publication_hook_unavailable',{kind:error instanceof Error?error.name:'unknown'});await retry(env,p,'hook_failed',now);}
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
  const body=await jsonBody(request) as {codeSha?:string;url?:string;id?:string;error?:string};
  const now=Date.now();
  if(path==='/api/publication/build/claim') {
    if(body.codeSha!==env.PUBLICATION_CODE_SHA||!body.url||!validDeployment(env,body.url))throw new ApiError('publication_mismatch',409);
    const p=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE state='triggering' AND code_sha=? ORDER BY sequence DESC LIMIT 1",body.codeSha);
    if(!p)throw new ApiError('no_publication',409);
    const result=await env.DB.prepare("UPDATE content_publications SET state='building',started_at=?,updated_at=?,deployment_url=? WHERE id=? AND state='triggering'").bind(now,now,body.url,p.id).run();
    if(result.meta.changes!==1)throw new ApiError('publication_claimed',409);
    return Response.json({id:p.id,codeSha:p.code_sha,snapshot:JSON.parse(p.snapshot_json)},{headers:{'Cache-Control':'no-store'}});
  }
  const p=await first<Publication>(env.DB,"SELECT * FROM content_publications WHERE id=? AND state='building'",body.id ?? '');
  if(!p||body.codeSha!==p.code_sha||body.url!==p.deployment_url)throw new ApiError('publication_mismatch',409);
  if(path==='/api/publication/build/prepared')await env.DB.prepare("UPDATE content_publications SET state='verifying',updated_at=? WHERE id=? AND state='building'").bind(now,p.id).run();
  else if(path==='/api/publication/build/failed')await retry(env,p,'build_failed',now);
  else throw new ApiError('not_found',404);
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
}

export async function servePublication(request:Request,env:CloudflareEnv):Promise<Response|null> {
  if(env.PUBLICATION_ENABLED!=='1'||!['GET','HEAD'].includes(request.method))return null;
  const url=new URL(request.url),asset=/^\/_publication-assets\/([a-f0-9-]{36})(\/_next\/static\/[a-zA-Z0-9_./-]+)$/.exec(url.pathname);
  if(!asset&&!publicRoutes.includes(url.pathname))return null;
  const p=asset?await first<Pick<Publication,'deployment_url'>>(env.DB,"SELECT deployment_url FROM content_publications WHERE id=? AND state='published'",asset[1]):await first<Pick<Publication,'deployment_url'>>(env.DB,'SELECT p.deployment_url FROM publication_active a JOIN content_publications p ON p.sequence=a.sequence WHERE a.singleton=1');
  if(!p?.deployment_url||!validDeployment(env,p.deployment_url))return new Response('Publication unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  if(asset&&asset[2].split('/').some(s=>s==='..'))return new Response('Not found',{status:404});
  const rsc=request.headers.get('rsc')==='1';
  const path=asset?asset[2]:`/_public/${url.pathname==='/'?'index':url.pathname.slice(1)}.${rsc?'rsc':'html'}.bin`;
  const r=await fetch(new URL(path,p.deployment_url),{method:request.method,redirect:'manual',signal:AbortSignal.timeout(15_000)});
  if(r.status>=300&&r.status<400){await r.body?.cancel();return new Response('Publication unavailable',{status:503,headers:{'Cache-Control':'no-store'}});}
  // Never forward visitor cookies or cache authenticated API responses.
  const headers=new Headers({'Content-Type':asset?(r.headers.get('content-type')??'application/octet-stream'):(rsc?'text/x-component':'text/html; charset=utf-8'),
    'Cache-Control':asset?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate',
    Vary:'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch'});
  return new Response(r.body,{status:r.status,headers});
}
