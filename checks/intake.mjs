import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {randomBytes} from 'node:crypto';

test('O socket privado aceita identidade do gateway, persiste e só exporta totais com credencial', {timeout:15000},async t=>{
  const directory=await mkdtemp(join(tmpdir(),'gov-test-'));
  const token=randomBytes(32).toString('hex'), origin='https://gov.example.org';
  const env={PATH:process.env.PATH,GOV_AUTH_MODE:'proxy',GOV_STATE_DIR:directory,GOV_ORIGIN:origin,GOV_EXPORT_TOKEN:token,GOV_HMAC_SECRET:randomBytes(32).toString('hex')};
  const catalog=JSON.parse(await readFile('dist/static/acervo.json'));
  const item=catalog.items[0].id;
  let child;
  async function start(){
    child=spawn(process.execPath,['server/start.mjs'],{env,stdio:['ignore','pipe','inherit']});
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error('Falha ao iniciar o socket.');})]);
  }
  async function stop(){
    if(child?.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}
  }
  t.after(async()=>{await stop();await rm(directory,{recursive:true,force:true});});
  const send=(path,headers={},data)=>new Promise((ok,fail)=>{
    const req=request({path:'/participar-api/'+path,socketPath:join(directory,'intake.sock'),
      headers,method:data?'POST':'GET',agent:false},res=>{
      let body='';
      res.on('data',part=>body+=part);
      res.on('end',()=>ok({code:res.statusCode,data:JSON.parse(body)}));
    });
    req.on('error',fail);
    req.end(data&&JSON.stringify(data));
  });
  const headers={'X-Gov-Issuer':'https://identity.example.org','X-Gov-Subject':'conta-privada','Content-Type':'application/json',Origin:origin};
  const input={batch:{version:1,sequence:1,changes:[{type:'priority',item,value:true}]}};
  await start();
  assert.equal((await send('minha')).code,401);
  assert.equal((await send('envios',{...headers,Origin:'https://other.example.org'},input)).code,403);
  assert.equal((await send('envios',headers,input)).code,200);
  assert.equal((await send('envios',headers,input)).code,409);
  assert.equal((await send('exportar?after=0',headers)).code,403);
  await stop();
  await start();
  assert.equal((await send('minha',headers)).data.items[item].priority,true);
  const {code,data}=await send('exportar?after=0',{Authorization:'Bearer '+token});
  assert.equal(code,200);
  assert.equal(data.totals.priorities[item],1);
  assert(!JSON.stringify(data).includes('conta-privada'));
  assert(!JSON.stringify(data).includes('accounts'));
  assert(!(await readFile(join(directory,'ledger.json'),'utf8')).includes('conta-privada'));
});
