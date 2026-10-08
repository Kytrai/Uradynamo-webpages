/** The only hostname search engines may ever index (once it is APP_BASE_URL). */
export const PRODUCTION_HOSTNAME = 'uradynamo.fi';

export type HostPolicy =
  | { redirectTo: string; indexable?: undefined }
  | { redirectTo?: undefined; indexable: boolean };

/**
 * Host-level crawling policy applied by worker.ts to every request.
 * - www.<canonical host> redirects permanently to the canonical host.
 * - Only the canonical host may be indexed, and only when that host is the
 *   production domain: preview, staging, workers.dev and local hosts stay
 *   noindex even if a deployment's APP_BASE_URL points at them.
 */
export function hostPolicy(requestUrl: string, appBaseUrl: string): HostPolicy {
  const url = new URL(requestUrl);
  const canonical = new URL(appBaseUrl).hostname;
  if (url.hostname === `www.${canonical}`) {
    url.hostname = canonical;
    return { redirectTo: url.toString() };
  }
  return { indexable: url.hostname === canonical && canonical === PRODUCTION_HOSTNAME };
}
