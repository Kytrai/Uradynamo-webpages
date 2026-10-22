import {defineConfig,devices} from '@playwright/test';
if(!/^[a-f0-9-]{36}$/.test(process.env.STATIC_PUBLICATION_ID??''))throw Error('An activated isolated publication ID is required');
export default defineConfig({
  testDir:'./tests/static-preview',outputDir:'test-results/static-preview-browser',workers:1,retries:0,timeout:45000,reporter:[['list']],
  use:{baseURL:'https://uradynamo-static-free-test.t3jato02.workers.dev',trace:'retain-on-failure',screenshot:'only-on-failure'},
  projects:[{name:'desktop',use:{...devices['Desktop Chrome'],viewport:{width:1440,height:900}}},{name:'mobile',use:{...devices['Pixel 5']}}],
});
