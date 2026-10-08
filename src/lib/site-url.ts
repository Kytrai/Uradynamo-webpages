/**
 * Canonical site origin, without trailing slash. Set NEXT_PUBLIC_SITE_URL for
 * the deployed application (e.g. "https://uradynamo.fi").
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "http://localhost:3000";
}

/** Indexing is allowed only on the real production deployment. */
export function isIndexable(): boolean {
  return process.env.NODE_ENV === "production";
}
