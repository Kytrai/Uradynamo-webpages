import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { SECURITY_CSP } from "./src/lib/cloudflare/headers";

initOpenNextCloudflareForDev();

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
  poweredByHeader: false,
  // Canonical origin for canonical tags, sitemap, robots, Open Graph and JSON-LD.
  // Inlined at build time; never derived from the request host, so a temporary
  // hostname (workers.dev) can never become canonical.
  env: { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://uradynamo.fi" },
  images: {
    // Uploaded images are served same-origin from R2 by the Worker (/media/*).
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    // Stock photos are served from Unsplash until the client's own photos are
    // added to /public/images (see src/content/images.ts).
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
    minimumCacheTTL: 2678400,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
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
