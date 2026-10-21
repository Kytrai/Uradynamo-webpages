// The repository deploys with Wrangler, rather than OpenNext's deploy command.
// Populate the read-only prerender cache locally before Wrangler bundles assets.
// This touches generated files only; it never calls a Cloudflare API or D1.
import { cp, mkdir, access } from 'node:fs/promises';
await access('.open-next/cache');
await mkdir('.open-next/assets/cdn-cgi/_next_cache', {recursive:true});
await cp('.open-next/cache','.open-next/assets/cdn-cgi/_next_cache',{recursive:true});
// Only this explicitly public, session-free page may bypass the Next runtime.
// Never automatically export admin panels, previews or arbitrary prerenders.
await mkdir('.open-next/assets/cdn-cgi/prerender',{recursive:true});
for (const extension of ['html','rsc']) {
  await cp(`.next/server/app/admin/login.${extension}`,`.open-next/assets/cdn-cgi/prerender/admin-login.${extension}`);
}
console.log('Prepared Workers static assets prerender cache.');
