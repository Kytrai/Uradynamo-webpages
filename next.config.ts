import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { SECURITY_CSP } from "./src/lib/cloudflare/headers";

if (process.env.URADYNAMO_STATIC_PUBLICATION !== '1') initOpenNextCloudflareForDev();

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: SECURITY_CSP,
  },
];

const nextConfig: NextConfig = {
  assetPrefix: process.env.URADYNAMO_PUBLICATION_ID ? `/_publication-assets/${process.env.URADYNAMO_PUBLICATION_ID}` : undefined,
  poweredByHeader: false,
  // Canonical origin for canonical tags, sitemap, robots, Open Graph and JSON-LD.
  // Inlined at build time; never derived from the request host, so a temporary
  // hostname (workers.dev) can never become canonical.
  env: { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://uradynamo.fi", URADYNAMO_STATIC_PUBLICATION:process.env.URADYNAMO_STATIC_PUBLICATION ?? '0', NEXT_PUBLIC_PUBLICATION_ID:process.env.URADYNAMO_PUBLICATION_ID ?? '' },
  images: {
    // No Next image optimizer on Workers. Unsplash stock photos are resized by
    // Unsplash via this loader; same-origin images (/images/*, R2 /media/*) are
    // served as-is (Photo marks them unoptimized).
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    // Stock photos are served from Unsplash until the client's own photos are
    // added to /public/images (see src/content/images.ts).
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
    ];
  },
  async redirects() {
    return [
      // www → apex (canonical).
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.uradynamo.fi" }],
        destination: "https://uradynamo.fi/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
