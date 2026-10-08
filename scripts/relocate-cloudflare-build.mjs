import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const [sourceRoot,targetRoot] = process.argv.slice(2);
if (!sourceRoot || !targetRoot) throw new Error('Expected isolated build and checkout paths');
const destination = targetRoot.replace(/^\/mnt\/([a-z])\//,(_,drive) => `${drive.toUpperCase()}:/`);
async function visit(directory) {
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const file = path.join(directory,entry.name);
    if (entry.isDirectory()) await visit(file);
    else if (entry.isFile() && /\.(mjs|js|json)$/.test(entry.name)) {
      const content = await readFile(file,'utf8');
      if (content.includes(sourceRoot)) await writeFile(file,content.replaceAll(sourceRoot,destination));
    }
  }
}
await visit(path.join(targetRoot,'.open-next'));
