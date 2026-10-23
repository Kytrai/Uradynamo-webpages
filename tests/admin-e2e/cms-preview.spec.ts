import {expect,test} from '@playwright/test';
import {ADMIN_AUTH_STATE} from './accounts.mjs';

test.use({storageState:ADMIN_AUTH_STATE});

test('draft preview loads fresh selected draft and published surrounding content',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  let revision=0;
  const surrounding:string[]=[];
  await page.route('**/api/admin/content?**',async route=>{
    const url=new URL(route.request().url());
    if(url.searchParams.get('key')!=='etusivu'){
      surrounding.push(url.searchParams.get('mode')??'draft');
      await route.continue();return;
    }
    expect(url.searchParams.has('mode')).toBe(false);
    const response=await route.fetch();
    expect(response.ok()).toBeTruthy();
    const body=await response.json();
    body.content.hero.title=`Tuore luonnos ${++revision}`;
    await route.fulfill({response,json:body});
  });
  await page.goto('/admin/esikatselu/etusivu');
  await expect(page.getByRole('heading',{level:1,name:/^Tuore luonnos 1(?:\s|$)/})).toBeVisible();
  await expect(page.getByRole('link',{name:'Takaisin muokkaukseen'})).toHaveAttribute('href','/admin/sisalto/etusivu');
  await page.reload();
  await expect(page.getByRole('heading',{level:1,name:/^Tuore luonnos 2(?:\s|$)/})).toBeVisible();
  expect(surrounding.length).toBeGreaterThan(0);
  expect(surrounding.every(mode=>mode==='published')).toBeTruthy();
  expect(errors).toEqual([]);
});

test('all draft preview variants render the real layouts without browser errors',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const key of ['etusivu','palvelut','ura-ja-osaaminen','opetus-ja-koulutus','fysioterapia-ja-toimintakyky','liike-ja-hyvinvointi','uradynamo','yhteystiedot','asetukset']){
    const response=await page.goto(`/admin/esikatselu/${key}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('main#main h1').first()).toBeVisible();
    await expect(page.getByRole('link',{name:'Takaisin muokkaukseen'})).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();
  }
  expect(errors).toEqual([]);
});
