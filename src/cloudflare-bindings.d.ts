export {};
declare global {
  type D1Database = import('@cloudflare/workers-types').D1Database;
  type R2Bucket = import('@cloudflare/workers-types').R2Bucket;
  type Queue<T = unknown> = import('@cloudflare/workers-types').Queue<T>;
}
