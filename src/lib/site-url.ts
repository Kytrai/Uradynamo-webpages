/**
 * Canonical site origin, without trailing slash. Set NEXT_PUBLIC_SITE_URL in
 * Vercel (e.g. "https://uradynamo.fi"). Until the custom domain is live it can
 * point at the *.vercel.app production URL.
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/** Indexing is allowed only on the real production deployment. */
export function isIndexable(): boolean {
  if (process.env.VERCEL_ENV) return process.env.VERCEL_ENV === "production";
  return process.env.NODE_ENV === "production";
}
