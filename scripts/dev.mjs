import {spawnSync} from 'node:child_process';
import '../build.mjs';
const cli = ['node_modules/wrangler/bin/wrangler.js'];
const opts=['--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--local'];
function run(args) {
  const p=spawnSync(process.execPath,[...cli,...args],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:'.wrangler/logs'}});
  if(p.status!==0) process.exit(p.status||1);
}
run(['d1','migrations','apply','DB',...opts]);
if(process.argv[2]!=='--migrate-only'){
  run(['dev',...opts,'--ip','127.0.0.1','--port',process.env.PORT||'5173',...process.argv.slice(2)]);
}
