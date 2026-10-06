import { defineCloudflareConfig } from "@opennextjs/cloudflare";

const config = defineCloudflareConfig({});

// Avoid calling the Worker build recursively from OpenNext's Next.js phase.
config.buildCommand = "npm run build:next";

export default config;
