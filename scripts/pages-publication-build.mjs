// Runs only in the Pages Node build environment, never in Workers or Actions.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,cp,stat,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash,createHmac} from 'node:crypto';
const routes=['/','/palvelut','/ura-ja-osaaminen','/opetus-ja-koulutus','/fysioterapia-ja-toimintakyky','/liike-ja-hyvinvointi','/uradynamo','/yhteystiedot','/ajanvaraus','/tietosuoja','/ajanvarausehdot'];
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const expected=process.env.PUBLICATION_APPROVED_SHA;
if(!/^[a-f0-9]{40}$/.test(expected??'')||sha!==expected||process.env.CF_PAGES_COMMIT_SHA!==sha)throw Error('Publisher code SHA is not the approved commit');
const origin=new URL(process.env.PUBLICATION_WORKER_ORIGIN);
if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash)throw Error('Invalid publication Worker origin');
const deployment=new URL(process.env.CF_PAGES_URL);
const secret=process.env.PUBLICATION_BUILD_SECRET;
if(!secret)throw Error('Builder credential missing');
const digest=s=>createHash('sha256').update(s).digest('hex');
async function protocol(action,body){
  const r=await fetch(new URL(`/api/publication/build/${action}`,origin),{method:'POST',redirect:'error',headers:{authorization:`Bearer ${secret}`,'content-type':'application/json'},body:JSON.stringify({...body,codeSha:sha,url:deployment.origin}),signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error(`Publication protocol ${action} HTTP ${r.status}`);
  return r.json();
}
let job;
try {
  job=await protocol('claim',{});
  if(job.codeSha!==sha||digest(job.snapshotJson)!==job.snapshotDigest||!/^[a-f0-9-]{36}$/.test(job.id))throw Error('Invalid immutable snapshot');
  const snapshot=JSON.parse(job.snapshotJson);
  if(!snapshot.entries||!Array.isArray(snapshot.media)||!Array.isArray(snapshot.videos))throw Error('Invalid snapshot shape');
  await writeFile('src/content/publication-snapshot.json',job.snapshotJson);
  const output=resolve('.pages-publication');
  if(output!==join(process.cwd(),'.pages-publication'))throw Error('Unsafe output directory');
  await rm(output,{recursive:true,force:true});
  execFileSync(process.execPath,['node_modules/next/dist/bin/next','build'],{stdio:'inherit',env:{...process.env,URADYNAMO_STATIC_PUBLICATION:'1',URADYNAMO_PUBLICATION_ID:job.id}});
  await mkdir(join(output,'_public'),{recursive:true});
  const appPaths=JSON.parse(await readFile('.next/server/app-paths-manifest.json','utf8'));
  const files={};
  for(const route of routes){
    const key=`/(site)${route==='/'?'':route}/page`;
    const entry=appPaths[key];
    if(!entry)throw Error(`Missing public route ${route}`);
    const base=route==='/'?'index':route.slice(1);
    for(const ext of ['html','rsc']){
      let text;
      for(const name of [`app/${base}.${ext}`,`app/(site)/${base}.${ext}`,entry.replace(/\.js$/,`.${ext}`)]){
        text=await readFile(join('.next/server',name),'utf8').catch(()=>undefined);
        if(text!==undefined)break;
      }
      if(!text?.trim()||(ext==='html'&&(!text.includes('<main')||!text.includes('Kytrai Oy'))))throw Error(`Incomplete public artifact ${route}.${ext}`);
      text=text.replaceAll('/images/',`/_publication-assets/${job.id}/images/`);
      // Pages canonicalizes *.html with a redirect. Store opaque HTML artifacts
      // so the Worker can fetch exact immutable bytes without following one.
      const name=`_public/${base}.${ext==='html'?'html.txt':ext}`;
      await writeFile(join(output,name),text);files[name]=digest(text);
    }
  }
  await cp('.next/static',join(output,'_next/static'),{recursive:true});
  await cp('public',output,{recursive:true});
  for(const name of ['_worker.js','_routes.json','functions']){
    if(await stat(join(output,name)).then(()=>true,()=>false))throw Error(`Unexpected executable output ${name}`);
  }
  const manifest={id:job.id,codeSha:sha,snapshotDigest:job.snapshotDigest,routes,files};
  const signature=createHmac('sha256',secret).update(JSON.stringify(manifest)).digest('hex');
  await writeFile(join(output,'publication-manifest.json'),JSON.stringify({...manifest,signature}));
  await writeFile(join(output,'_headers'),'/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Cache-Control: public, max-age=31536000, immutable\n');
  await writeFile(join(output,'robots.txt'),'User-agent: *\nDisallow: /\n');
  console.log(`Prepared public revision ${job.id}; ${routes.length} HTML/RSC routes; code ${sha}; ${Object.keys(files).length} checked files`);
  await protocol('prepared',{id:job.id});
}catch(error){
  if(job)await protocol('failed',{id:job.id}).catch(()=>{});
  throw error;
}
