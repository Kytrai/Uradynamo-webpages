import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Only build-time prerendered routes use this read-only cache. Live CMS,
// authenticated pages and booking APIs remain dynamic and are never cached here.
const config = defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});

// Avoid calling the Worker build recursively from OpenNext's Next.js phase.
config.buildCommand = "npm run build:next";

export default config;
