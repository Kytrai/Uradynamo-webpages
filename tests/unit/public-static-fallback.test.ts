import {it,expect,vi} from 'vitest';
import {serveStaticPublicFallback} from '@/lib/cloudflare/public-static-fallback';
import type {CloudflareEnv} from '@/lib/cloudflare/types';
it('serves a missing public page as an actual static 404 and preserves HEAD/RSC semantics',async()=>{
 const fetcher=vi.fn(async(request:Request)=>new Response(request.method==='HEAD'?null:'existing-404-ui'));const env={PUBLICATION_ENABLED:'1',ASSETS:{fetch:fetcher}} as unknown as CloudflareEnv;
 const response=await serveStaticPublicFallback(new Request('https://test.example/missing',{method:'HEAD',headers:{rsc:'1'}}),env);
 expect(response!.status).toBe(404);expect(response!.headers.get('content-type')).toBe('text/x-component');expect((fetcher.mock.calls[0][0] as Request).method).toBe('HEAD');
});
it('serves metadata without SSR and fails closed when an artifact is missing',async()=>{
 const env={PUBLICATION_ENABLED:'1',ASSETS:{fetch:async()=>new Response('metadata')}} as unknown as CloudflareEnv;
 expect((await serveStaticPublicFallback(new Request('https://test.example/sitemap.xml'),env))!.headers.get('content-type')).toContain('application/xml');
 env.ASSETS={fetch:async()=>new Response(null,{status:404})} as unknown as NonNullable<CloudflareEnv['ASSETS']>;
 expect((await serveStaticPublicFallback(new Request('https://test.example/missing'),env))!.status).toBe(503);
 expect((await serveStaticPublicFallback(new Request('https://test.example/missing',{method:'POST'}),env))!.status).toBe(405);
 env.PUBLICATION_ENABLED='0';expect(await serveStaticPublicFallback(new Request('https://test.example/'),env)).toBeNull();
});
