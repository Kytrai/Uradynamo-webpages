import {readFileSync,readdirSync} from 'node:fs';
import {createHash,createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beforeAll,beforeEach,afterAll,it,expect} from 'vitest';
import {publicRoutes} from '@/lib/cloudflare/publication';
let runtime:Miniflare,redirect=false;
let manifest:Record<string,unknown>|null=null;
const requests:string[]=[],sha='a'.repeat(40),id='11111111-1111-4111-8111-111111111111';
beforeAll(async()=>{
  const bundle=await build({stdin:{contents:`import {servePublication,dispatchPublication} from './src/lib/cloudflare/publication';
    export default {async fetch(request,env){if(new URL(request.url).pathname==='/dispatch'){await dispatchPublication(env);return Response.json(await env.DB.prepare('SELECT state,error_code FROM content_publications WHERE sequence=2').first());}return await servePublication(request,env)??new Response('not found',{status:404});}};`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',tsconfig:'tsconfig.json'});
  runtime=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-10-01',d1Databases:['DB'],bindings:{PUBLICATION_ENABLED:'1',PUBLICATION_CODE_SHA:sha,PUBLICATION_PROJECT:'publisher-test',PUBLICATION_HOOK:'https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/test-only',PUBLICATION_BUILD_SECRET:'test-only'},outboundService:async request=>{
    requests.push(request.url);
    if(manifest&&new URL(request.url).pathname==='/publication-manifest.json')return Response.json(manifest);
    return redirect?new Response(null,{status:302,headers:{Location:'https://must-not-follow.example/'}}):new Response('immutable-static-page');
  }}));
  const db=await runtime.getD1Database('DB');
  for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()){
    const sql=readFileSync(`migrations/${file}`,'utf8').replace(/^--.*$/gm,'');
    for(const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP|UPDATE)\b|$)/).filter(s=>s.trim()))await db.prepare(statement).run();
  }
  await db.batch([
    db.prepare("INSERT INTO content_publications(sequence,id,code_sha,snapshot_json,state,created_at,due_at,updated_at,deployment_url) VALUES(1,?,?,'{}','published',0,0,0,'https://1234abcd.publisher-test.pages.dev')").bind(id,sha),
    db.prepare("INSERT INTO content_publications(sequence,id,code_sha,snapshot_json,state,created_at,due_at,updated_at) VALUES(2,?,?,'{}','pending',0,0,0)").bind('22222222-2222-4222-8222-222222222222',sha),
    db.prepare('INSERT INTO publication_active(singleton,sequence,activated_at) VALUES(1,1,0)'),
  ]);
},60000);
afterAll(async()=>{await runtime?.dispose();});
beforeEach(async()=>{redirect=false;manifest=null;requests.length=0;const db=await runtime.getD1Database('DB');await db.batch([db.prepare('DELETE FROM publication_verifications'),db.prepare('UPDATE publication_active SET sequence=1,previous_sequence=NULL'),db.prepare("UPDATE content_publications SET state='pending',error_code=NULL,attempts=0 WHERE sequence=2"),db.prepare('DELETE FROM publication_budget')]);});
it('streams an immutable publication using actual workerd fetch',async()=>{
  const response=await runtime.dispatchFetch('https://app.example/');expect(response.status).toBe(200);expect(await response.text()).toBe('immutable-static-page');expect(requests).toHaveLength(1);
});
it('rejects a redirected immutable artifact without following its Location',async()=>{
  redirect=true;const response=await runtime.dispatchFetch('https://app.example/');expect(response.status).toBe(502);expect(requests).toHaveLength(1);expect(requests[0]).not.toContain('must-not-follow');
});
it('triggers a hook in workerd without the unsupported redirect error mode',async()=>{
  const response=await runtime.dispatchFetch('https://app.example/dispatch');expect(await response.json()).toEqual({state:'triggering',error_code:null});expect(requests).toHaveLength(1);
});
it('rejects a hook redirect and records a permanent failure',async()=>{
  redirect=true;const response=await runtime.dispatchFetch('https://app.example/dispatch');expect(await response.json()).toEqual({state:'failed',error_code:'hook_redirect_blocked'});expect(requests).toHaveLength(1);
});
for(const valid of [true,false])it(`verifies the Node builder HMAC in actual workerd (valid=${valid})`,async()=>{
  const files=Object.fromEntries(publicRoutes.flatMap(route=>['html.txt','rsc'].map(ext=>[`_public/${route==='/'?'index':route.slice(1)}.${ext}`,createHash('sha256').update('immutable-static-page').digest('hex')])));
  const payload={id:'22222222-2222-4222-8222-222222222222',codeSha:sha,snapshotDigest:createHash('sha256').update('{}').digest('hex'),routes:publicRoutes,files};
  manifest={...payload,signature:createHmac('sha256',valid?'test-only':'wrong-key').update(JSON.stringify(payload)).digest('hex')};
  const db=await runtime.getD1Database('DB');await db.prepare("UPDATE content_publications SET state='verifying',started_at=?,updated_at=?,attempts=1,deployment_url='https://1234abcd.publisher-test.pages.dev' WHERE sequence=2").bind(Date.now(),Date.now()).run();
  let response=await runtime.dispatchFetch('https://app.example/dispatch');
  if(valid)for(let i=0;i<11;i++)response=await runtime.dispatchFetch('https://app.example/dispatch');
  expect((await response.json() as {state:string}).state).toBe(valid?'published':'retry');
  expect(requests).toHaveLength(valid?23:1);
});
