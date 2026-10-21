import {requireSession} from './auth';
import {ApiError,type CloudflareEnv} from './types';
import {adminArtifact,staticAdminRoute} from '../admin/static-routes.mjs';

/** Authorize before reading a session-free admin shell, including every RSC request. */
export async function serveStaticAdmin(request:Request,env:CloudflareEnv):Promise<Response|null>{
  if(!env.ASSETS||!['GET','HEAD'].includes(request.method))return null;
  const url=new URL(request.url),route=staticAdminRoute(url.pathname);
  if(!route)return null;
  try{await requireSession(env,request,false,Date.now(),route==='/admin/tili');}
  catch(error){
    if(error instanceof ApiError&&(error.status===401||error.code==='password_change_required'))
      return new Response(null,{status:307,headers:{Location:new URL(error.status===401?'/admin/login':'/admin/tili',url).href,'Cache-Control':'no-store'}});
    return new Response('Admin unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  }
  const rsc=request.headers.get('rsc')==='1';
  const artifact=new URL(adminArtifact(route,rsc?'rsc':'html'),url);
  const response=await env.ASSETS.fetch(new Request(artifact,{method:request.method}));
  if(!response.ok)return new Response('Admin unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  const headers=new Headers(response.headers);
  headers.set('Content-Type',rsc?'text/x-component':'text/html; charset=utf-8');
  headers.set('Cache-Control','no-store');
  headers.set('Vary','RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch');
  return new Response(response.body,{status:response.status,headers});
}
