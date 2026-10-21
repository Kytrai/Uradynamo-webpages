// Cloudflare Pages build command; never deploys Worker application code.
import {readFile,writeFile,mkdir,cp,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
const origin=process.env.PUBLICATION_ORIGIN;
const secret=process.env.PUBLICATION_BUILD_SECRET;
const codeSha=process.env.CF_PAGES_COMMIT_SHA;
const deployment=process.env.CF_PAGES_URL?new URL(process.env.CF_PAGES_URL).origin+'/':null;
if(!origin||!secret||!deployment||!/^[a-f0-9]{40}$/.test(codeSha??''))throw Error('Missing Pages publication configuration');
const source=new URL(origin);
if(source.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(source.hostname))throw Error('HTTPS required');
const api=async(action,body)=>{
 const r=await fetch(new URL(`/api/publication/build/${action}`,source),{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({codeSha,url:deployment,...body}),signal:AbortSignal.timeout(30_000),redirect:'error'});
 if(!r.ok)throw Error(`Publication ${action} rejected (${r.status})`);return r.json();
};
let job;
try {
 job=await api('claim',{});
 // Validate/sanitize again in the build environment. Never build drafts, bookings,
 // contacts or sessions. The claim response is a public-content-only snapshot.
 await mkdir('.wrangler',{recursive:true});
 await build({entryPoints:['src/lib/cloudflare/content.ts'],outfile:'.wrangler/publication-validator.cjs',bundle:true,packages:'external',platform:'node',format:'cjs',logLevel:'silent'});
 const {validateContent}=createRequire(import.meta.url)('../.wrangler/publication-validator.cjs');
 const snapshot=job.snapshot;
 if(!snapshot||typeof snapshot.entries!=='object'||!Array.isArray(snapshot.media)||!Array.isArray(snapshot.videos))throw Error('Invalid snapshot');
 for(const [key,value] of Object.entries(snapshot.entries))snapshot.entries[key]=validateContent(key,value);
 await writeFile('src/content/publication-snapshot.json',JSON.stringify(snapshot));
 if(process.env.PUBLICATION_TEST_FAIL_BUILD==='1')throw Error('Intentional isolated build failure');
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','build'],{stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',URADYNAMO_STATIC_PUBLICATION:'1',PUBLICATION_ASSET_PREFIX:`/_publication-assets/${job.id}`}});
 const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});
 if(exit!==0)throw Error('Static build failed');
 const routes=['/','/palvelut','/ura-ja-osaaminen','/opetus-ja-koulutus','/fysioterapia-ja-toimintakyky','/liike-ja-hyvinvointi','/uradynamo','/yhteystiedot','/ajanvaraus','/tietosuoja','/ajanvarausehdot'];
 await mkdir('pages-publication/_public',{recursive:true});
 const assetPrefix=`/_publication-assets/${job.id}/_next/static/`;
 for(const route of routes){
  const name=route==='/'?'index':route.slice(1);
  for(const ext of ['html','rsc']){
   const file=`.next/server/app/${name}.${ext}`;
   const text=await readFile(file,'utf8');
   if(text.length<100||ext==='html'&&(!text.includes('<html')||!text.includes('<h1')))throw Error(`Invalid rendered route ${name}`);
   if(ext==='html'&&!text.includes(assetPrefix))throw Error(`Missing versioned assets ${name}`);
   // .bin avoids Pages' automatic .html canonical redirects. The Worker sets
   // HTML/RSC Content-Type explicitly and streams the immutable deployment.
   await writeFile(`pages-publication/_public/${name}.${ext}.bin`,text);
  }
 }
 await cp('.next/static','pages-publication/_next/static',{recursive:true});
 if((await stat('public')).isDirectory())await cp('public','pages-publication',{recursive:true});
 await writeFile('pages-publication/publication-manifest.json',JSON.stringify({id:job.id,codeSha,routes}));
 await writeFile('pages-publication/robots.txt','User-agent: *\nDisallow: /\n');
 await writeFile('pages-publication/_headers','/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n');
 await api('prepared',{id:job.id});
 console.log(`Prepared public-content revision ${job.id}; activation awaits successful Pages deployment verification.`);
}catch(error){
 if(job)await api('failed',{id:job.id}).catch(()=>{});
 // Do not print request bodies, tokens, URLs or raw provider diagnostics.
 console.error(error instanceof Error?error.message:'Publication failed');process.exitCode=1;
}
