import type {CloudflareEnv} from './types';
/** In publication mode, auxiliary pages and misses must not initialize Next SSR. */
export async function serveStaticPublicFallback(request:Request,env:CloudflareEnv):Promise<Response|null>{
  if(env.PUBLICATION_ENABLED!=='1')return null;
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  if(!env.ASSETS)return new Response('Publication unavailable',{status:503});
  const path=new URL(request.url).pathname,rsc=request.headers.get('rsc')==='1';
  const metadata:Partial<Record<string,{file:string;type:string}>>={
    '/sitemap.xml':{file:'sitemap.xml',type:'application/xml; charset=utf-8'},
    '/robots.txt':{file:'robots.txt',type:'text/plain; charset=utf-8'},
    '/icon.svg':{file:'icon.svg',type:'image/svg+xml'},
    '/opengraph-image':{file:'opengraph-image',type:'image/png'},
  };
  const entry=metadata[path];
  const file=entry?.file??('not-found.'+(rsc?'rsc':'html'));
  const response=await env.ASSETS.fetch(new Request(new URL('/cdn-cgi/prerender/'+file,request.url),{method:request.method}));
  if(!response.ok)return new Response('Publication unavailable',{status:503});
  const headers=new Headers(response.headers);
  headers.set('Content-Type',entry?entry.type:rsc?'text/x-component':'text/html; charset=utf-8');
  headers.set('Cache-Control','no-store');
  if(!entry)headers.set('Vary','RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch');
  return new Response(response.body,{status:entry?200:404,headers});
}
