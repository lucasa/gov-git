import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';
import {repoName,initialEdition,initialCommit} from '../shared/repository.mjs';
import { readCatalog } from './catalog.mjs';

// A local edit is a draft. Only show a Git revision for a clean data directory.
function revision() {
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  try {
    if(git('status','--porcelain','--','dados','shared','scripts/catalog.mjs','scripts/bundle-catalog.mjs'))return null;
    return git('rev-parse','HEAD');
  } catch {return null;}
}

export async function bundleCatalog({directory='dist',flat=false}={}) {
  const {catalog,files,manifest,edition}=await readCatalog();
  // The published seed was checked against the bytes of the initial GitHub commit.
  const source=!flat && edition===initialEdition?{repository:repoName,commit:initialCommit}:{commit:revision()};
  if(flat && source.commit && process.env.GITHUB_REPOSITORY===repoName)source.repository=repoName;
  const info={schemaVersion:catalog.schemaVersion,edition,...source,files:manifest};
  files['manifesto.json']=Buffer.from(JSON.stringify(info,null,2)+'\n');
  files['LEIA-ME.md']=await readFile('dados/LEIA-ME.md');
  const zip=zipSync(files,{mtime:new Date(2000,0,1),level:6});
  await mkdir(directory+'/dados',{recursive:true});
  for(const [filename,bytes] of Object.entries(files))await writeFile(directory+'/dados/'+filename,bytes);
  await writeFile(directory+'/dados/acervo-csv.zip',zip);
  await writeFile(directory+'/acervo.json',JSON.stringify(catalog,null,2)+'\n');
  return {catalog,edition,files:{...files,'acervo-csv.zip':zip}};
}
