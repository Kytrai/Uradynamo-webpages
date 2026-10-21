import { collectImageRefs } from '@/lib/cms/fields';
import { ApiError, first, query, type CloudflareEnv } from './types';
import { publicationConfigured } from './publication';

const MAX_BYTES = 4 * 1024 * 1024;
export type MediaRow = { id:string; object_key:string; filename:string; content_type:string; size:number; alt_text:string;
  width:number; height:number; focal_x:number; focal_y:number; created_at:number };
export function mediaItem(row: MediaRow) {
  return { id:row.id,url:`/media/${row.object_key}`,alt:row.alt_text,originalName:row.filename,width:row.width,height:row.height,
    sizeBytes:row.size,focalX:row.focal_x,focalY:row.focal_y,createdAt:new Date(row.created_at).toISOString() };
}
export function imageMetadata(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const ascii = (a:number,b:number) => String.fromCharCode(...bytes.subarray(a,b));
  if (bytes.length >= 45 && [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n) && ascii(12,16) === 'IHDR'
    && ascii(bytes.length - 8,bytes.length - 4) === 'IEND') {
    return { type:'image/png',ext:'png',width:v.getUint32(16),height:v.getUint32(20) };
  }
  if (bytes.length > 20 && bytes[0] === 255 && bytes[1] === 216 && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217) {
    let pos = 2;
    while (pos + 4 < bytes.length) {
      if (bytes[pos++] !== 255) break;
      while (bytes[pos] === 255) pos++;
      const marker = bytes[pos++];
      if (marker === 218 || marker === 217) break;
      const size = v.getUint16(pos);
      if (size < 2 || pos + size > bytes.length) break;
      if ([192,193,194].includes(marker) && size >= 8) return {type:'image/jpeg',ext:'jpg',height:v.getUint16(pos + 3),width:v.getUint16(pos + 5)};
      pos += size;
    }
  }
  if (bytes.length >= 30 && ascii(0,4) === 'RIFF' && ascii(8,12) === 'WEBP' && v.getUint32(4,true) + 8 === bytes.length) {
    if (ascii(12,16) === 'VP8X') {
      const uint24 = (p:number) => bytes[p] | bytes[p+1] << 8 | bytes[p+2] << 16;
      return {type:'image/webp',ext:'webp',width:uint24(24) + 1,height:uint24(27) + 1};
    }
    if (ascii(12,16) === 'VP8 ' && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42)
      return {type:'image/webp',ext:'webp',width:v.getUint16(26,true) & 16383,height:v.getUint16(28,true) & 16383};
    if (ascii(12,16) === 'VP8L' && bytes[20] === 47) {
      const bits = v.getUint32(21,true);
      return {type:'image/webp',ext:'webp',width:(bits & 16383) + 1,height:((bits >>> 14) & 16383) + 1};
    }
  }
  throw new ApiError('invalid_image',422);
}
export async function uploadImage(env: CloudflareEnv, bytes: Uint8Array, filename: string, claimedType: string, alt: string, replaceId?: string) {
  if (!bytes.length || bytes.length > MAX_BYTES) throw new ApiError('too_large',413);
  const meta = imageMetadata(bytes);
  const extension = filename.toLowerCase().split('.').pop();
  if (meta.type !== claimedType || !(meta.ext === 'jpg' ? ['jpg','jpeg'].includes(extension ?? '') : extension === meta.ext) || meta.width < 200 || meta.height < 200
    || meta.width > 10000 || meta.height > 10000 || meta.width * meta.height > 50_000_000) throw new ApiError('invalid_image',422);
  if (typeof alt !== 'string' || alt.length > 300) throw new ApiError('validation',422);
  const old = replaceId ? await first<MediaRow>(env.DB,'SELECT * FROM media WHERE id = ?',replaceId) : null;
  if (replaceId && !old) throw new ApiError('not_found',404);
  const id = replaceId ?? crypto.randomUUID(), key = `media/${crypto.randomUUID()}.${meta.ext}`, now = Date.now();
  const clean = filename.split(/[\\/]/).pop()!.replace(/[^\p{L}\p{N} ._()-]/gu,'').slice(0,200);
  await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:meta.type,cacheControl:'public, max-age=31536000, immutable'}});
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO media(id,object_key,filename,content_type,size,alt_text,width,height,created_at)
        VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET object_key = excluded.object_key,filename = excluded.filename,
        content_type = excluded.content_type,size = excluded.size,width = excluded.width,height = excluded.height`)
        .bind(id,key,clean,meta.type,bytes.length,alt,meta.width,meta.height,now),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('media.upload',id,'owner',now),
    ]);
  } catch (error) { await env.MEDIA.delete(key).catch(() => undefined); throw error; }
  // Preserve previous immutable object URLs for browsers already holding a page.
  // Old versions are harmless and can be removed later by a retention job.
  return mediaItem((await first<MediaRow>(env.DB,'SELECT * FROM media WHERE id = ?',id))!);
}
export async function deleteImage(env: CloudflareEnv, id: string) {
  if (publicationConfigured(env) && await first(env.DB,"SELECT 1 FROM content_publications p,json_tree(p.snapshot_json,'$.entries') j WHERE j.type='text' AND j.value=? LIMIT 1",`media:${id}`))
    throw new ApiError('in_use',409);
  const content = await query<{draft:string;published_value:string|null}>(env.DB,'SELECT draft,published_value FROM content_entries');
  if (content.some(row => [...collectImageRefs(JSON.parse(row.draft)),...collectImageRefs(row.published_value ? JSON.parse(row.published_value) : null)].includes(`media:${id}`)))
    throw new ApiError('in_use',409);
  const row = await first<MediaRow>(env.DB,'SELECT * FROM media WHERE id = ?',id);
  if (!row) throw new ApiError('not_found',404);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM media WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('media.delete',id,'owner',Date.now()),
  ]);
  await env.MEDIA.delete(row.object_key);
}
