import { ApiError, first, query, type CloudflareEnv } from './types';
import { limitedBody } from './security';
export type VideoRow = {id:string;object_key:string;filename:string;content_type:string;expected_size:number;status:string;width:number|null;height:number|null;duration_seconds:number|null;created_at:number};
export function videoItem(row:VideoRow) {
  return {id:row.id,url:`/media/${row.object_key}`,mimeType:row.content_type,originalName:row.filename,sizeBytes:row.expected_size,
    width:row.width,height:row.height,durationSeconds:row.duration_seconds,createdAt:new Date(row.created_at).toISOString()};
}
export async function startVideo(env:CloudflareEnv,name:string,size:number,type:string) {
  const ext = ({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'} as Record<string,string>)[type];
  if (!ext || !Number.isInteger(size) || size < 1 || size > 50 * 1024 * 1024 || name.length > 200) throw new ApiError('invalid_video',422);
  const id = crypto.randomUUID(), key = `video/${id}.${ext}`;
  await env.DB.prepare('INSERT INTO videos(id,object_key,filename,content_type,expected_size,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id,key,name.split(/[\\/]/).pop()!.replace(/[^\p{L}\p{N} ._()-]/gu,''),type,size,Date.now()).run();
  return {id,uploadUrl:`/api/admin/videos/${id}/upload`,contentType:type};
}
export async function putVideo(env:CloudflareEnv,id:string,request:Request) {
  const row = await first<VideoRow>(env.DB,'SELECT * FROM videos WHERE id = ?',id);
  if (!row || row.status !== 'pending') throw new ApiError('not_found',404);
  if (Number(request.headers.get('content-length')) !== row.expected_size || request.headers.get('content-type') !== row.content_type || !request.body) throw new ApiError('invalid_video',422);
  const metadata = {httpMetadata:{contentType:row.content_type,cacheControl:'public, max-age=31536000, immutable'}};
  const Stream = (globalThis as unknown as {FixedLengthStream?:new(length:number) => {readable:ReadableStream;writable:WritableStream}}).FixedLengthStream;
  if (Stream) {
    // Workers preserves a known length and enforces it without buffering 50MB.
    const stream = new Stream(row.expected_size);
    await Promise.all([request.body.pipeTo(stream.writable),
      env.MEDIA.put(row.object_key,stream.readable as unknown as import('@cloudflare/workers-types').ReadableStream,metadata)]);
  } else {
    // Node-only test/dev callers cannot pass their native streams through the
    // Miniflare R2 proxy as a known-length Workers stream.
    const bytes = await limitedBody(request,row.expected_size);
    if (bytes.length !== row.expected_size) throw new ApiError('invalid_video',422);
    await env.MEDIA.put(row.object_key,bytes,metadata);
  }
}
/** Container signature from the first 64 bytes; never trusts the declared type or filename. */
export function sniffVideo(bytes:Uint8Array):'video/mp4'|'video/webm'|'video/quicktime'|null {
  const ascii = (a:number,b:number) => String.fromCharCode(...bytes.subarray(a,b));
  return bytes.length >= 12 && ascii(4,8) === 'ftyp' ? (ascii(8,12) === 'qt  ' ? 'video/quicktime' : 'video/mp4')
    : bytes.length >= 4 && [26,69,223,163].every((n,i) => bytes[i] === n) && ascii(0,64).includes('webm') ? 'video/webm' : null;
}
export async function completeVideo(env:CloudflareEnv,id:string,meta:{width?:number;height?:number;durationSeconds?:number}) {
  const row = await first<VideoRow>(env.DB,'SELECT * FROM videos WHERE id = ?',id);
  if (!row) throw new ApiError('not_found',404);
  if (row.status === 'ready') return videoItem(row);
  const object = await env.MEDIA.get(row.object_key,{range:{offset:0,length:64}});
  if (!object) throw new ApiError('upload_missing',422);
  const type = sniffVideo(new Uint8Array(await object.arrayBuffer()));
  if (!type || object.size !== row.expected_size || (type === 'video/webm') !== (row.content_type === 'video/webm')) {
    await env.MEDIA.delete(row.object_key); throw new ApiError('invalid_video',422);
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE videos SET status = 'ready',width = ?,height = ?,duration_seconds = ? WHERE id = ?")
      .bind(meta.width ?? null,meta.height ?? null,meta.durationSeconds ?? null,id),
    env.DB.prepare("INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES('video.upload',?,'owner',?)").bind(id,Date.now()),
  ]);
  return videoItem((await first<VideoRow>(env.DB,'SELECT * FROM videos WHERE id = ?',id))!);
}
export async function deleteVideo(env:CloudflareEnv,id:string) {
  const row = await first<VideoRow>(env.DB,'SELECT * FROM videos WHERE id = ?',id);
  if (!row) throw new ApiError('not_found',404);
  try {await env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();}
  catch {throw new ApiError('in_use',409);}
  await env.MEDIA.delete(row.object_key);
}
export const listVideos = (db:D1Database) => query<VideoRow>(db,"SELECT * FROM videos WHERE status = 'ready' ORDER BY created_at DESC");
