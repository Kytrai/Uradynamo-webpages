import { expect, test } from '@playwright/test';
import { ADMIN_AUTH_STATE } from './accounts.mjs';

test.use({ storageState: ADMIN_AUTH_STATE });

test('admin can recover from an initial API outage without reloading the page', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/admin/services', async route => {
    requests++;
    if (requests === 1) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' });
    } else {
      await route.continue();
    }
  });
  await page.goto('/admin/palvelut');
  await expect(page.getByRole('status')).toHaveText('Tietojen lataus epäonnistui. Yritä uudelleen.');
  await page.getByRole('button', { name: 'Yritä uudelleen', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Palvelut', exact: true })).toBeVisible();
  expect(requests).toBe(2);
});

test('admin sees a clear empty state for a booking search with no matches', async ({ page }) => {
  await page.goto('/admin/varaukset');
  await page.getByRole('textbox', { name: 'Hae nimellä tai sähköpostilla' }).fill('no-match-readiness-824c9');
  await page.getByRole('button', { name: 'Hae', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Haku päivitetty.');
  await expect(page.getByText('Ei hakuehtoja vastaavia varauksia.', { exact: true })).toBeVisible();
});
