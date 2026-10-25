import { expect, test } from '@playwright/test';
import { BOOKING_E2E } from './env.mjs';
import { CONTACT_EMAIL } from '../../src/lib/email-config';

test('primary email links and structured data on desktop and mobile', async ({ page }) => {
  for (const path of ['/yhteystiedot', '/', '/tietosuoja']) {
    await page.goto(path);
    const links = page.locator('a[href^="mailto:"]');
    expect(await links.count()).toBeGreaterThan(0);
    for (const link of await links.all()) {
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', 'mailto:' + CONTACT_EMAIL);
      await expect(link).toHaveText(CONTACT_EMAIL);
    }
    expect(await page.locator('body').innerText()).not.toMatch(/johanna@lsts\.fi|johanna@uradynamo\.fi|info@uradynamo\.fi/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.goto('/');
  expect(await page.locator('script[type="application/ld+json"]').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining(CONTACT_EMAIL)]));
});

test('contact form persists and sends one notification with the customer reply address', async ({ page, context }, info) => {
  await context.setExtraHTTPHeaders({'cf-connecting-ip': info.project.name === 'desktop' ? '10.8.0.1' : '10.8.0.2'});
  await context.route('https://challenges.cloudflare.com/turnstile/v0/api.js**', route => route.fulfill({contentType:'text/javascript',body:"window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};"}));
  const email = 'contact-' + info.project.name + '@example.test';
  await page.goto('/yhteystiedot');
  await page.locator('#contact-name').fill('Test Customer');
  await page.locator('#contact-email').fill(email);
  await page.locator('#contact-message').fill('Local contact delivery regression test');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole('status')).toBeVisible();
  await expect.poll(async () => {
    const result = await fetch('http://127.0.0.1:' + BOOKING_E2E.emailPort + '/emails');
    const data = await result.json();
    return data.emails.filter((m: {to:string[];text:string;replyTo:string}) => m.to.includes(BOOKING_E2E.ownerEmail) && m.text.includes(email) && m.replyTo === email).length;
  }).toBe(1);
});
