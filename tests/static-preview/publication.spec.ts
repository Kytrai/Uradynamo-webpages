import {readFileSync} from 'node:fs';
import {test,expect} from '@playwright/test';
const publication=process.env.STATIC_PUBLICATION_ID!;
const routes=['/','/palvelut','/ura-ja-osaaminen','/opetus-ja-koulutus','/fysioterapia-ja-toimintakyky','/liike-ja-hyvinvointi','/uradynamo','/yhteystiedot','/ajanvaraus','/tietosuoja','/ajanvarausehdot'];
for(const route of routes)test(`real Pages publication: ${route}`,async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const response=await page.goto(route);expect(response!.status()).toBe(200);expect(response!.headers()['x-uradynamo-publication']).toBe(publication);
  await expect(page.locator('main').first()).toBeVisible();await expect(page.getByRole('heading',{level:1}).first()).toBeVisible();
  const credit=page.locator('footer').getByRole('link',{name:/^Kytrai Oy/});await expect(credit).toHaveAttribute('href','https://kytrai.fi');await expect(credit).toHaveAttribute('target','_blank');await expect(credit).toHaveAttribute('rel','noopener noreferrer');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
test('client navigation keeps one publication and loads live booking services',async({page})=>{
  const errors:string[]=[],checks:Promise<void>[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{if(response.request().headers().rsc==='1'&&!new URL(response.url()).pathname.startsWith('/api/'))checks.push((async()=>{expect((await response.allHeaders())['x-uradynamo-publication']).toBe(publication);})());});
  await page.goto('/');await page.getByRole('link',{name:'Varaa aika',exact:true}).filter({visible:true}).first().click();
  await expect(page).toHaveURL(/\/ajanvaraus/);await expect(page.getByRole('button',{name:/^Fysioterapia/})).toBeVisible();
  await Promise.all(checks);expect(errors).toEqual([]);
});
test('contact topic query survives static HTML hydration',async({page})=>{
  await page.goto('/yhteystiedot?aihe=koulutus');await expect(page.getByText('Kerro organisaatiostanne, kohderyhmästä ja toivotusta aiheesta tai ajankohdasta.',{exact:true})).toBeVisible();
});
test('authenticated calendar and draft preview load through protected static shells',async({page,context})=>{
  const path=process.env.STATIC_ADMIN_FIXTURE;if(!path)throw Error('A synthetic isolated admin fixture is required');
  const session=JSON.parse(readFileSync(path,'utf8')) as {token:string;expires:number};if(!/^[a-f0-9]{64}$/.test(session.token)||session.expires<=Date.now())throw Error('Synthetic session expired');
  await context.addCookies([{name:'__Host-uradynamo_session',value:session.token,url:'https://uradynamo-static-free-test.t3jato02.workers.dev',secure:true,httpOnly:true,sameSite:'Lax'}]);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const calendar=await page.goto('/admin/kalenteri');expect(calendar!.status()).toBe(200);await expect(page.getByRole('heading',{level:1})).toBeVisible();
  const preview=await page.goto('/admin/esikatselu/etusivu');expect(preview!.status()).toBe(200);await expect(page.getByRole('heading',{level:1})).toBeVisible();await expect(page.getByText(/luonnos, ei vielä julkaistu/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('metadata and missing pages use complete static artifacts',async({page,request})=>{
  for(const [path,type] of [['/sitemap.xml','application/xml'],['/icon.svg','image/svg+xml'],['/opengraph-image','image/png']]){
    const response=await request.get(path);expect(response.status()).toBe(200);expect(response.headers()['content-type']).toContain(type);
  }
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const response=await page.goto('/isolated-readiness-missing-page');expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading',{name:'Sivua ei l?ytynyt.',exact:true})).toBeVisible();
  await expect(page.locator('footer').getByRole('link',{name:/^Kytrai Oy/})).toHaveAttribute('href','https://kytrai.fi');
  expect(errors).toEqual([]);
});
