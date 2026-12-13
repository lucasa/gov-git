import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {verifyPR} from '../shared/contributions.mjs';

// Executed from the base revision only. Treat the checkout and PR text as data.
const {pull_request:pr}=JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));
const base=await readFile(new URL('../contribuidores.json',import.meta.url),'utf8');
const next=execFileSync('git',['show','HEAD:contribuidores.json'],{cwd:process.argv[2],encoding:'utf8'});
try {
  verifyPR(pr,base,next);
  console.log('Identificação e preferência de crédito conferidas.');
} catch(e){
  console.error(e instanceof SyntaxError?'JSON de créditos inválido.':e.message);
  process.exitCode=1;
}
