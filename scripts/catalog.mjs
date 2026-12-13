import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { assemble, columns, parseTable } from '../shared/schema.mjs';
export { columns };
const digest = data => createHash('sha256').update(data).digest('hex');

export async function readCatalog(dir='dados',revision) {
  const tables={},files={},manifest=[];
  // Resolve a branch/tag only once. Read the exact committed bytes, without checking it out.
  const git=(...args)=>execFileSync('git',args,{cwd:dir,stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
  const sourceCommit=revision ? git('rev-parse','--verify','--end-of-options',revision+'^{commit}').toString().trim() : null;
  const names=sourceCommit?git('ls-tree','-z','--name-only',sourceCommit,'--','.').toString().split('\0'):await readdir(dir);
  for(const key of Object.keys(columns)){
    const filename=key+'.csv';
    if(!names.includes(filename))throw new Error('Falta o arquivo '+filename);
    if(!sourceCommit&&!(await lstat(join(dir,filename))).isFile())throw new Error(filename+' precisa ser um arquivo comum.');
    const bytes=sourceCommit?git('cat-file','blob',sourceCommit+':./'+filename):await readFile(join(dir,filename));
    const rows=parseTable(key,bytes);
    tables[key]=rows;
    files[filename]=bytes;
    manifest.push({file:filename,rows:rows.length,sha256:digest(bytes)});
  }
  const extra=names.find(n=>/\.csv$/i.test(n)&&!Object.hasOwn(files,n));
  if(extra)throw new Error('Arquivo CSV desconhecido: '+extra);
  const catalog=assemble(tables);
  const edition=digest(JSON.stringify({manifest,catalog}));
  return {catalog,files,tables,manifest,edition,sourceCommit};
}
