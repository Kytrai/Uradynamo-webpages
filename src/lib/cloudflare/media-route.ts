import type { CloudflareEnv } from './types';
export async function serveMedia(request:Request,env:CloudflareEnv):Promise<Response> {
  const key = new URL(request.url).pathname.slice('/media/'.length);
  if (!/^(media\/[a-f0-9-]{36}\.(jpg|png|webp)|video\/[a-f0-9-]{36}\.(mp4|webm|mov))$/.test(key)
    || !['GET','HEAD'].includes(request.method)) return new Response('Not found',{status:404});
  if (key.startsWith('video/')) {
    const ready = await env.DB.prepare("SELECT id FROM videos WHERE object_key = ? AND status = 'ready'").bind(key).first();
    if (!ready) return new Response('Not found',{status:404});
  }
  const metadata = await env.MEDIA.head(key);
  if (!metadata) return new Response('Not found',{status:404});
  const headers = new Headers({'Content-Type':metadata.httpMetadata?.contentType ?? 'application/octet-stream',
    'Cache-Control':'public, max-age=31536000, immutable','Accept-Ranges':'bytes',ETag:metadata.httpEtag,
    'X-Content-Type-Options':'nosniff'});
  const rangeHeader = request.headers.get('range');
  let offset = 0,length = metadata.size,status = 200;
  if (rangeHeader && request.method === 'GET') {
    const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    offset = match ? Number(match[1]) : -1;
    const end = match?.[2] ? Number(match[2]) : metadata.size - 1;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end) || offset < 0 || offset >= metadata.size || end < offset)
      return new Response(null,{status:416,headers:{'Content-Range':`bytes */${metadata.size}`}});
    length = Math.min(end,metadata.size - 1) - offset + 1;status = 206;
    headers.set('Content-Range',`bytes ${offset}-${offset + length - 1}/${metadata.size}`);
  }
  headers.set('Content-Length',String(length));
  if (request.method === 'HEAD') return new Response(null,{status,headers});
  const object = await env.MEDIA.get(key,status === 206 ? {range:{offset,length}} : undefined);
  return object ? new Response(object.body as unknown as BodyInit,{status,headers}) : new Response('Not found',{status:404});
}
