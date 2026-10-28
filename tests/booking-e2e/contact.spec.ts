import { expect, test } from '@playwright/test';
import { BOOKING_E2E } from './env.mjs';

test('contact verification loads near the form and a normal submission delivers once', async ({ page }, info) => {
  let scripts = 0;
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js**', route => {
    scripts++;
    return route.fulfill({ contentType:'text/javascript', body:
      "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};" });
  });
  await page.goto('/yhteystiedot');
  await expect(page.getByRole('heading', { level:1 })).toBeVisible();
  if (info.project.name === 'mobile') {
    await page.waitForLoadState('networkidle');
    expect(scripts).toBe(0);
    await expect(page.getByRole('button', {name:'Lähetä viesti'})).toBeDisabled();
  }
  const email = `contact-${info.project.name}@example.test`;
  await page.getByRole('textbox', {name:'Nimi',exact:true}).fill('Suorituskyky Testi');
  await page.getByRole('textbox', {name:'Sähköposti',exact:true}).fill(email);
  await page.getByRole('textbox', {name:'Viesti',exact:true}).fill('Yhteydenoton toimivuustesti.');
  const button = page.getByRole('button', {name:'Lähetä viesti'});
  await button.scrollIntoViewIfNeeded();
  await expect(page.getByText('Henkilötietojasi käsitellään yhteydenottosi tai ajanvarauksesi hoitamiseksi.')).toBeVisible();
  await expect(page.getByRole('link', {name:'tietosuojaselosteestamme'})).toHaveAttribute('href','/tietosuoja');
  await expect(button).toBeEnabled();
  expect(scripts).toBe(1);
  const response = page.waitForResponse(r => r.url().endsWith('/api/contact') && r.request().method() === 'POST');
  await button.click();
  expect((await response).status()).toBe(200);
  await expect(page.getByRole('status')).toContainText('Kiitos');
  await expect.poll(async () => {
    const r = await fetch(`http://127.0.0.1:${BOOKING_E2E.emailPort}/emails`);
    const {emails} = await r.json() as {emails:{text:string}[]};
    return emails.filter(e => e.text.includes(email)).length;
  }).toBe(1);
});
