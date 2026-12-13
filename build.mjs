import {build} from 'esbuild';
import {bundleCatalog} from './scripts/bundle-catalog.mjs';
import {mkdir, readdir,readFile,writeFile,cp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {extname,sep} from 'node:path';
const {edition,files:downloads}=await bundleCatalog();
const mime={'.csv':'text/csv; charset=utf-8','.zip':'application/zip','.json':'application/json; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.pdf':'application/pdf','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain','.md':'text/markdown; charset=utf-8'};
const files={};
const stage=await build({entryPoints:['ui/showcase.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,write:false});
const js=stage.outputFiles[0].contents;
files['/showcase.js']=[mime['.js'],Buffer.from(js).toString('base64'),createHash('sha256').update(js).digest('hex')];
for(const [file,data] of Object.entries(downloads)){
  files['/dados/'+file]=[mime[extname(file)],Buffer.from(data).toString('base64'),createHash('sha256').update(data).digest('hex')];
}
// Share the repository's guide, PR template, and opt-in checks with the public portal.
const sources=new Map([
  ['AGENTS.md','AGENTS.md'],
  ['modelo-pr.md','.github/PULL_REQUEST_TEMPLATE.md'],
  ['contributions.js','shared/contributions.mjs'],
]);
for(const name of await readdir('public',{recursive:true})){
  const path=name.split(sep).join('/');
  if(sources.has(path))throw new Error('Arquivo público duplicado: '+path);
  sources.set(path,'public/'+name);
}
for(const path of [...sources.keys()].sort()){
  const type=mime[extname(path)];
  if(!type) continue;
  const data=await readFile(sources.get(path));
  files['/'+path]=[type,data.toString('base64'),createHash('sha256').update(data).digest('hex')];
}
await mkdir('dist/server',{recursive:true});
await cp('drizzle','dist/drizzle',{recursive:true});

await build({entryPoints:['worker/index.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,alias:{'csv-parse/sync':'csv-parse/browser/esm/sync'},
  banner:{js:'const assets='+JSON.stringify(files)+';'},define:{CATALOG_EDITION:JSON.stringify(edition)},outfile:'dist/server/index.js'});
await writeFile('dist/server/wrangler.json',JSON.stringify({
  name:'gov-git',main:'index.js',compatibility_date:'2026-01-01',
  d1_databases:[{binding:'DB',database_name:'local',migrations_dir:'../drizzle',database_id:'00000000-0000-4000-8000-000000000000'}]
}));
