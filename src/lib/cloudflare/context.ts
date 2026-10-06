import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { CloudflareEnv } from './types';

export function cloudflareEnv(): CloudflareEnv | null {
  try { return getCloudflareContext().env as unknown as CloudflareEnv; }
  catch { return null; }
}
