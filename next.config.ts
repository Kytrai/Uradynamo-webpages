import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    // Stock photos are served from Unsplash until the client's own photos are
    // added to /public/images (see src/content/images.ts).
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
    minimumCacheTTL: 2678400,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      // www → apex (canonical). Vercel's domain settings do this too; this is a safety net.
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
