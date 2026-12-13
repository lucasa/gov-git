import {readFile,writeFile} from 'node:fs/promises';
import {readCatalog} from './catalog.mjs';
import {integrate} from '../server/ledger.mjs';

// Read only the public projection. Do not log server responses or credentials.
const target='participacao/publico.json';
const current=JSON.parse(await readFile(target,'utf8'));
const url=new URL(process.env.GOV_EXPORT_URL);
if(url.protocol!=='https:'||url.username||url.password||!process.env.GOV_EXPORT_TOKEN)throw new Error('Configure a URL HTTPS e a credencial de exportação.');
url.searchParams.set('after',current.cursor);
const response=await fetch(url,{headers:{Authorization:'Bearer '+process.env.GOV_EXPORT_TOKEN},
  redirect:'error',signal:AbortSignal.timeout(25000)});
if(!response.ok)throw new Error('Falha ao obter lote · HTTP '+response.status);
const {catalog}=await readCatalog();
const next=integrate(catalog,current,await response.json());
const normalized=s=>JSON.stringify(s,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
if(normalized(next)!==normalized(current))await writeFile(target,JSON.stringify(next,null,2)+'\n');
