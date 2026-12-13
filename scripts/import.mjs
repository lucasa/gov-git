import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { readCatalog } from './catalog.mjs';

try {
  const [dir,revision,...rest]=process.argv.slice(2);
  if(!dir || rest.length)throw new Error('Uso: npm run dados:importar -- <pasta-dos-csvs> [revisão-git]');
  const {files,edition,sourceCommit}=await readCatalog(dir,revision);
  const pending=execFileSync('git',['status','--porcelain','--','dados/*.csv'],{encoding:'utf8'});
  if(pending)throw new Error('Há alterações nos CSVs locais. Guarde essas alterações antes de importar outra edição.');
  // Copy only validated bytes. The guide, scripts and any unrelated files stay untouched.
  for(const [file,bytes] of Object.entries(files))await writeFile('dados/'+file,bytes);
  if(sourceCommit)console.log('Commit de origem',sourceCommit);
  console.log('Acervo importado em dados/ · SHA-256',edition);
  console.log('Confira git diff -- dados e execute npm test antes de publicar.');
} catch(e) {
  console.error(e.message);
  process.exitCode=1;
}
