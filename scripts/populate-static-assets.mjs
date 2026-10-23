// The repository deploys with Wrangler, rather than OpenNext's deploy command.
// Populate the read-only prerender cache locally before Wrangler bundles assets.
// This touches generated files only; it never calls a Cloudflare API or D1.
import { cp, mkdir, access } from 'node:fs/promises';
import {adminStaticRoutes,adminArtifact} from '../src/lib/admin/static-routes.mjs';
await access('.open-next/cache');
await mkdir('.open-next/assets/cdn-cgi/_next_cache', {recursive:true});
await cp('.open-next/cache','.open-next/assets/cdn-cgi/_next_cache',{recursive:true});
// Explicit session-free shells only. Worker authorizes each protected request;
// personal data is fetched through authenticated APIs, never embedded here.
await mkdir('.open-next/assets/cdn-cgi/prerender',{recursive:true});
for (const extension of ['html','rsc']) {
  await cp(`.next/server/app/admin/login.${extension}`,`.open-next/assets/cdn-cgi/prerender/admin-login.${extension}`);
}
for(const route of adminStaticRoutes)for(const extension of ['html','rsc']){
  await cp(`.next/server/app${route}.${extension}`,`.open-next/assets${adminArtifact(route,extension)}`);
}
console.log('Prepared Workers static assets prerender cache.');

for(const extension of ['html','rsc'])await cp(`.next/server/app/internal-static-not-found.${extension}`,`.open-next/assets/cdn-cgi/prerender/not-found.${extension}`);
for(const name of ['sitemap.xml','robots.txt','icon.svg','opengraph-image'])await cp(`.next/server/app/${name}.body`,`.open-next/assets/cdn-cgi/prerender/${name}`);
