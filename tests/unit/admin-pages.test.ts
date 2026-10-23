import {beforeEach,expect,it,vi} from 'vitest';
import {serveAdminPage} from '@/lib/cloudflare/admin-pages';
import type {CloudflareEnv} from '@/lib/cloudflare/types';
let session:Record<string,unknown>|null;
let env:CloudflareEnv;
const asset=vi.fn(async(request:Request)=>new Response(request.method==='HEAD'?null:'identity-free shell'));
const first=vi.fn(async()=>session);
const request=(path='/admin/kalenteri',authenticated=true,headers:Record<string,string>={})=>new Request(`https://preview.example${path}`,{headers:{...(authenticated?{Cookie:`__Host-uradynamo_session=${'a'.repeat(64)}`} : {}),...headers}});
beforeEach(()=>{vi.clearAllMocks();session={admin_user_id:'fixture',user_email:'owner@example.invalid',email:'owner@example.invalid',must_change_password:0};env={DB:{prepare:()=>({bind:()=>({first})})},ASSETS:{fetch:asset}} as unknown as CloudflareEnv;});
it('never serves a shell to an absent or revoked session, including dynamic admin paths',async()=>{
 for(const path of ['/admin/kalenteri','/admin/esikatselu/etusivu','/admin/varaukset/private-id']){
  const r=await serveAdminPage(request(path,false),env);expect(r?.status).toBe(307);expect(r?.headers.get('location')).toBe('https://preview.example/admin/login');
 }
 session=null;expect((await serveAdminPage(request(),env))?.status).toBe(307);expect(asset).not.toHaveBeenCalled();
});
it('checks D1 on every HTML/RSC request so revocation takes effect immediately',async()=>{
 expect((await serveAdminPage(request(),env))?.status).toBe(200);
 session=null;expect((await serveAdminPage(request('/admin/kalenteri',true,{RSC:'1'}),env))?.status).toBe(307);
 expect(first).toHaveBeenCalledTimes(2);expect(asset).toHaveBeenCalledTimes(1);
});
it('enforces required password change before the shell and allows only the account page',async()=>{
 session!.must_change_password=1;
 expect((await serveAdminPage(request(),env))?.headers.get('location')).toBe('https://preview.example/admin/tili');
 expect(asset).not.toHaveBeenCalled();expect((await serveAdminPage(request('/admin/tili'),env))?.status).toBe(200);
});
it('streams only allowlisted identity-free artifacts with private headers and correct RSC type',async()=>{
 const r=await serveAdminPage(request('/admin/sisalto/etusivu',true,{RSC:'1'}),env);
 expect(await r?.text()).toBe('identity-free shell');expect(r?.headers.get('cache-control')).toBe('no-store');expect(r?.headers.get('content-type')).toBe('text/x-component');expect(r?.headers.get('x-robots-tag')).toContain('noindex');
 expect(asset.mock.calls[0][0].url).toBe('https://preview.example/cdn-cgi/prerender/admin-panels/admin/sisalto/etusivu.rsc');
 expect(await serveAdminPage(request('/admin/unknown'),env)).toBeNull();
});
it('serves draft preview and booking deep-link shells only after live authorization',async()=>{
 for(const path of ['/admin/esikatselu/etusivu','/admin/varaukset/private-id']){
  const r=await serveAdminPage(request(path),env);expect(r?.status).toBe(200);
  expect(r?.headers.get('cache-control')).toBe('no-store');
 }
 expect(asset.mock.calls[0][0].url).toContain('/admin/esikatselu/etusivu.html');
 expect(asset.mock.calls[1][0].url).toContain('/admin/varaukset.html');
 session!.must_change_password=1;
 expect((await serveAdminPage(request('/admin/esikatselu/etusivu'),env))?.status).toBe(307);
});
