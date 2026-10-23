// The repository deploys with Wrangler, rather than OpenNext's deploy command.
// Populate the read-only prerender cache locally before Wrangler bundles assets.
// This touches generated files only; it never calls a Cloudflare API or D1.
import { cp, mkdir, access, readFile } from 'node:fs/promises';
import {dirname} from 'node:path';
await access('.open-next/cache');
await mkdir('.open-next/assets/cdn-cgi/_next_cache', {recursive:true});
await cp('.open-next/cache','.open-next/assets/cdn-cgi/_next_cache',{recursive:true});
// Explicitly selected identity-free shells only. The Worker gates every admin
// page with a live session before serving these; APIs authorize independently.
// Preview shells fetch their drafts through live authenticated APIs. Never
// package draft content or private server-rendered data.
await mkdir('.open-next/assets/cdn-cgi/prerender',{recursive:true});
for (const extension of ['html','rsc']) {
  await cp(`.next/server/app/admin/login.${extension}`,`.open-next/assets/cdn-cgi/prerender/admin-login.${extension}`);
}
const routes=JSON.parse(await readFile('src/content/admin-static-routes.json','utf8'));
for(const route of routes)for(const extension of ['html','rsc']){
  const destination=`.open-next/assets/cdn-cgi/prerender/admin-panels${route}.${extension}`;
  await mkdir(dirname(destination),{recursive:true});
  await cp(`.next/server/app${route}.${extension}`,destination);
}
console.log('Prepared Workers static assets prerender cache.');
