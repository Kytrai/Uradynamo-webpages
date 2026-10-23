import routes from '@/content/admin-static-routes.json';
import {cookieToken,sessionForToken} from './auth';
import type {CloudflareEnv} from './types';
const staticRoutes=new Set(routes);

/** Live authorization always precedes the static shell or Next fallback.
 * These build artifacts contain UI only; identity and data come from live APIs. */
export async function serveAdminPage(request:Request,env:CloudflareEnv):Promise<Response|null>{
  const url=new URL(request.url),path=url.pathname;
  if(path!=='/admin'&&!path.startsWith('/admin/'))return null;
  if(path==='/admin/login')return null;
  const token=cookieToken(request),session=token?await sessionForToken(env,token):null;
  const redirect=!session?'/admin/login':session.must_change_password===1&&path!=='/admin/tili'?'/admin/tili':null;
  if(redirect)return new Response(null,{status:307,headers:{Location:new URL(redirect,url).href,'Cache-Control':'no-store'}});
  // This legacy deep link renders the identical bookings list component. Its
  // shell contains no booking id/data; the browser retains the actual URL for
  // navigation and every data request still goes through authenticated APIs.
  const shellPath=/^\/admin\/varaukset\/[^/]+$/.test(path)?'/admin/varaukset':path;
  if(!staticRoutes.has(shellPath))return null;
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
  if(!env.ASSETS)return new Response('Admin shell unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  const rsc=request.headers.get('rsc')==='1';
  const asset=new URL(`/cdn-cgi/prerender/admin-panels${shellPath}.${rsc?'rsc':'html'}`,url);
  const response=await env.ASSETS.fetch(new Request(asset,{method:request.method}));
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','no-store');headers.set('X-Robots-Tag','noindex, nofollow');
  headers.set('Content-Type',rsc?'text/x-component':'text/html; charset=utf-8');
  headers.set('Vary','RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch');
  return new Response(response.body,{status:response.status,headers});
}
