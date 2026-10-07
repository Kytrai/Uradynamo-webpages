import type { Page } from "@playwright/test";

/**
 * Wait for finite entrance animations (e.g. `.animate-rise`) to finish, so axe audits
 * the settled page. Mid-fade text is blended into its background and would otherwise
 * be reported as low contrast.
 */
export const settleAnimations = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
    .map((a) => a.finished.catch(() => undefined))));
