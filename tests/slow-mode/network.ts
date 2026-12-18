import type { Page } from "@playwright/test";

// Browser-level network throttling through the Chrome DevTools Protocol,
// configured separately from the server-side Slow Mode (src/lib/slow-mode.ts).
// Chromium only; other browsers run unthrottled.

export type NetworkProfileName = "NONE" | "SLOW" | "EXTREME";
export interface NetworkProfile {
  /** Added round-trip latency, ms. */
  latency: number;
  /** Bytes per second; -1 = unlimited. */
  downloadThroughput: number;
  uploadThroughput: number;
  /** Percentage of dropped packets, where the browser supports it. */
  packetLoss?: number;
}

export const NETWORK_PROFILES: Record<NetworkProfileName, NetworkProfile | null> = {
  NONE: null,
  // Roughly a weak 3G connection.
  SLOW: { latency: 400, downloadThroughput: 500_000 / 8, uploadThroughput: 250_000 / 8 },
  // Barely usable mobile edge coverage.
  EXTREME: { latency: 1_500, downloadThroughput: 250_000 / 8, uploadThroughput: 100_000 / 8, packetLoss: 2 },
};

export function networkProfileName(value = process.env.NETWORK_PROFILE): NetworkProfileName {
  const name = String(value ?? "NONE").trim().toUpperCase();
  return name in NETWORK_PROFILES ? (name as NetworkProfileName) : "NONE";
}

/** Applies the profile to `page`. Returns what was applied (null = unthrottled). */
export async function applyNetworkProfile(page: Page, name: NetworkProfileName = networkProfileName()) {
  const profile = NETWORK_PROFILES[name];
  if (!profile) return null;
  if (page.context().browser()?.browserType().name() !== "chromium") return null;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const base = { offline: false, latency: profile.latency, downloadThroughput: profile.downloadThroughput, uploadThroughput: profile.uploadThroughput };
  if (profile.packetLoss) {
    // packetLoss is a newer CDP parameter; older Chromium rejects it, so fall back without it.
    try {
      await cdp.send("Network.emulateNetworkConditions", { ...base, packetLoss: profile.packetLoss } as typeof base);
      return profile;
    } catch { /* unsupported: continue without packet loss */ }
  }
  await cdp.send("Network.emulateNetworkConditions", base);
  return { ...profile, packetLoss: undefined };
}
