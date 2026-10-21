import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beforeAll,beforeEach,afterAll,describe,it,expect} from 'vitest';
import {serveStaticAdmin} from '@/lib/cloudflare/admin-static';
import {sha256,type CloudflareEnv} from '@/lib/cloudflare/types';
import {adminStaticRoutes} from '@/lib/admin/static-routes.mjs';
import {pageDefinitions} from '@/lib/cms/pages';
let mf:Miniflare,env:CloudflareEnv;
const token='a'.repeat(64),base='https://test.example',requests:Request[]=[];
beforeAll(async()=>{
  mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-10-01',d1Databases:['DB']}));
  env={DB:await mf.getD1Database('DB'),APP_BASE_URL:base,ASSETS:{fetch:async(request:Request)=>{requests.push(request);return new Response('session-free-shell');}}} as unknown as CloudflareEnv;
  for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    const sql=readFileSync(`migrations/${file}`,'utf8').replace(/^--.*$/gm,'');
    for(const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP|UPDATE)\b|$)/).filter(s=>s.trim()))await env.DB.prepare(statement).run();
  }
},60000);
afterAll(async()=>{await mf?.dispose();});
beforeEach(async()=>{
  requests.length=0;const now=Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_sessions'),
    env.DB.prepare("UPDATE admin_users SET must_change_password=0 WHERE id='default-admin'"),
    env.DB.prepare("INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,admin_user_id,auth_method) VALUES(?,'admin@uradynamo.fi','test-csrf',?,?,'default-admin','password')").bind(await sha256(token),now+3600000,now),
  ]);
});
const call=(path='/admin/kalenteri',headers:HeadersInit={cookie:`__Host-uradynamo_session=${token}`})=>serveStaticAdmin(new Request(base+path,{headers}),env);
describe('static admin shells preserve server-side access control',()=>{
  it.each([false,true])('does not read any asset for an anonymous request (RSC=%s)',async rsc=>{
    const headers:HeadersInit=rsc?{rsc:'1','next-router-segment-prefetch':'/_tree'}:{};
    const response=await call('/admin/kalenteri',headers);expect(response!.status).toBe(307);expect(response!.headers.get('location')).toBe(base+'/admin/login');expect(requests).toHaveLength(0);
  });
  it('checks revocation and expiration in live D1 on every request',async()=>{
    await env.DB.prepare('UPDATE admin_sessions SET revoked_at=?').bind(Date.now()).run();expect((await call())!.status).toBe(307);
    await env.DB.prepare('UPDATE admin_sessions SET revoked_at=NULL,expires_at=?').bind(Date.now()-1).run();expect((await call())!.status).toBe(307);expect(requests).toHaveLength(0);
  });
  it('preserves the required password-change gate while keeping the account reachable',async()=>{
    await env.DB.prepare("UPDATE admin_users SET must_change_password=1 WHERE id='default-admin'").run();
    const denied=await call();expect(denied!.headers.get('location')).toBe(base+'/admin/tili');expect(requests).toHaveLength(0);
    expect((await call('/admin/tili'))!.status).toBe(200);expect(requests).toHaveLength(1);
  });
  it('streams authorized HTML/RSC without forwarding session cookies to assets',async()=>{
    const response=await call('/admin/kalenteri',{cookie:`__Host-uradynamo_session=${token}`,RSC:'1'});
    expect(await response!.text()).toBe('session-free-shell');expect(response!.headers.get('content-type')).toBe('text/x-component');expect(response!.headers.get('cache-control')).toBe('no-store');
    expect(new URL(requests[0].url).pathname).toBe('/cdn-cgi/prerender/admin--kalenteri.rsc');expect(requests[0].headers.get('cookie')).toBeNull();
  });
  it('authorizes draft preview shells too and covers every CMS definition',async()=>{
    for(const page of pageDefinitions){expect(adminStaticRoutes).toContain(`/admin/sisalto/${page.key}`);expect(adminStaticRoutes).toContain(`/admin/esikatselu/${page.key}`);}
    expect((await call('/admin/esikatselu/etusivu',{}))!.status).toBe(307);expect(requests).toHaveLength(0);
    expect((await call('/admin/esikatselu/etusivu'))!.status).toBe(200);
    expect(await call('/api/admin/content')).toBeNull();expect(await call('/admin/esikatselu/unknown')).toBeNull();
  });
  it('fails closed when the database is unavailable',async()=>{
    const broken={...env,DB:{prepare(){throw Error('unavailable');}}} as unknown as CloudflareEnv;
    const response=await serveStaticAdmin(new Request(base+'/admin',{headers:{cookie:`__Host-uradynamo_session=${token}`}}),broken);
    expect(response!.status).toBe(503);expect(requests).toHaveLength(0);
  });
});
