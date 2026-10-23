// Keep the Next/DOM compilation free of Workers' conflicting global APIs while
// using Cloudflare's own runtime class declaration for the workerd-only module.
declare module 'cloudflare:workers' {
  export const DurableObject: typeof import('@cloudflare/workers-types').CloudflareWorkersModule.DurableObject;
}
