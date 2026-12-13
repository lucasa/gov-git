import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {generateKeyPairSync,sign} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions,Response as MFResponse} from 'miniflare';
import {unzipSync} from 'fflate';
import {catalogAccess} from '../worker/catalog.js';
import {initialCommit,initialEdition,repoId} from '../shared/repository.mjs';
import {formatIdentity,publicCredit} from '../shared/contributions.mjs';
import {syncGithub} from '../worker/github.js';
import {buildStories,shuffled} from '../public/selection.js';
import {groupParticipants} from '../public/people.js';

const json=async f=>JSON.parse(await readFile(f,'utf8'));
test('Destaques • uma política, participantes e tarefas diretas de cada épico federal',async()=>{
  const catalog=await json('dist/acervo.json');
  const participants=groupParticipants(catalog);
  const all=buildStories(catalog,participants);
  const epics=catalog.items.filter(i=>i.kind==='epic');
  assert.ok(epics.length>0);
  assert.equal(all.length,epics.length);
  for(const i of catalog.items)assert.ok(i.scope==='federal'&&i.instrument&&i.source.quote&&i.source.url,i.id);
  for(const {epic,policies} of all){
    const people=participants.get(epic.id);
    assert.ok(new Set(people.map(p=>p.dimension)).size>=2,epic.id);
    assert.ok(people.every(p=>p.quote&&p.url&&p.role));
    for(const p of policies){
      assert.ok(p.people.length&&p.tasks.length,p.work.title);
      assert.ok(p.tasks.every(t=>t.kind==='task'&&t.parent===p.work.id));
      assert.ok(p.linked,p.work.id);
      assert.ok(p.people.every(person=>person.record.id===p.work.id || person.record.parent===p.work.id
        || (p.work.plan && people.some(s=>s.name===person.name))));
    }
  }
  for(const random of [()=>0,()=>.99999,Math.random]){
    const deck=shuffled(all,random);
    assert.equal(deck.length,epics.length);
    assert.deepEqual(new Set(deck.map(c=>c.epic.id)),new Set(epics.map(e=>e.id)));
  }
});

test('GitHub • identidade, revisão, arquivos e votos após uma troca atômica do acervo',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'gov-git',modules:true,
    outboundService:async req=>{
      const result=await remote(req.url,{redirect:'manual'});
      return new MFResponse(await result.arrayBuffer(),{status:result.status});
    },scriptPath:'dist/server/index.js',d1Databases:['DB'],compatibilityDate:'2026-01-01'}]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const f of (await readdir('dist/drizzle')).filter(n=>n.endsWith('.sql')).sort()){
    const sql=await readFile('dist/drizzle/'+f,'utf8');
    for(const q of sql.split('--> statement-breakpoint'))await db.prepare(q.trim()).run();
  }
  const get=path=>mf.dispatchFetch('https://test.invalid/'+path);
  const api=async path=>{const r=await get(path);assert.equal(r.status,200);return r.json()};
  assert.equal((await mf.dispatchFetch('https://test.invalid/api/github/sync',{method:'POST'})).status,403);
  const guidePage=await get('agentes');
  assert.equal(guidePage.status,200);
  const html=await guidePage.text();
  assert.match(html,/Guia para <span>agentes/);
  assert.doesNotMatch(html,/Repositório em preparação/);
  assert.match(html,/github.com\/lucasa\/gov-git\/compare/);
  assert.match(html,/Ainda não há créditos públicos/);
  assert.match(html,/href="\/gov-git-data.zip"/);
  assert.match(await (await get('')).text(),/href="\/agentes"/);
  assert.match((await get('llms.txt')).headers.get('content-type'),/text\/plain/);
  assert.match(await (await get('llms.txt')).text(),/AGENTS.md/);
  assert.equal((await mf.dispatchFetch('https://test.invalid/contribuidores',{redirect:'manual'})).headers.get('location'),'/agentes#contribuidores');
  assert.deepEqual(await api('contribuidores.json'),[]);
  for(const path of ['agentes','agentes.json','contribuidores.json','llms.txt']){
    const head=await mf.dispatchFetch('https://test.invalid/'+path,{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(await head.text(),'');
    assert.equal((await mf.dispatchFetch('https://test.invalid/'+path,{method:'POST'})).status,405);
  }
  const sources={
    'AGENTS.md':'AGENTS.md','modelo-pr.md':'.github/PULL_REQUEST_TEMPLATE.md',
    'agents.css':'public/agents.css','agents.js':'public/agents.js','contributions.js':'shared/contributions.mjs'
  };
  for(const [path,source] of Object.entries(sources)){
    assert.equal(await (await get(path)).text(),await readFile(source,'utf8'));
  }
  // The download is the historic inaugural archive, independent of future CSVs and guides.
  const pack=unzipSync(new Uint8Array(await (await get('gov-git-data.zip')).arrayBuffer()));
  assert.deepEqual(JSON.parse(Buffer.from(pack['gov-git-data/contribuidores.json'])),[]);
  assert.equal(Object.keys(pack).filter(name=>name.endsWith('.csv')).length,10);
  const queue=await api('agentes.json');
  assert.equal(queue.repositorio,'https://github.com/lucasa/gov-git');
  assert.equal(queue.estado,'aguardando_sincronizacao');
  assert.equal(queue.canal,'pull_request');
  assert.equal(queue.credito_padrao,'não');
  const info=await api('dados/manifesto.json');
  if(info.edition===initialEdition){
    assert.equal(info.repository,'lucasa/gov-git');
    assert.equal(info.commit,initialCommit);
    for(const {file} of info.files)assert.deepEqual(Buffer.from(pack['gov-git-data/dados/'+file]),await readFile('dados/'+file));
  }
  const original=await api('acervo.json');
  assert.equal(queue.tarefas.length,original.items.filter(i=>i.kind==='task'&&i.stage==='backlog'&&i.nature==='obrigacao').length);
  for(const task of queue.tarefas){
    const item=original.items.find(i=>i.id===task.id);
    assert.equal(item.scope,'federal');
    assert.equal(item.kind,'task');
    assert.equal(item.stage,'backlog');
    assert.equal(item.source.url,task.fonte.url);
  }
  const id=await db.prepare('SELECT id FROM materials LIMIT 1').first('id');
  await db.prepare("INSERT INTO votes(owner,material,choice) VALUES ('visitor',?,1)").bind(id).run();
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const jwk={...publicKey.export({format:'jwk'}),kid:'test',use:'sig'};
  const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const repo='lucasa/gov-git',issuer='https://token.actions.githubusercontent.com';
  const now=Math.floor(Date.now()/1000);
  let sha=info.edition===initialEdition?initialCommit:'1'.repeat(40),run=1,broken=false,stale=false,accesses=0;
  const signToken=(overrides={})=>{
    const payload={iss:issuer,aud:'gov-git-catalog',repository:repo,repository_owner_id:'651557',
      repository_id:repoId,repository_visibility:'public',workflow_ref:repo+'/.github/workflows/sincronizar.yml@refs/heads/main',
      ref:'refs/heads/main',sha,workflow_sha:sha,event_name:'push',run_number:String(run),iat:now,exp:now+300,nbf:now,...overrides};
    const input=b64({alg:'RS256',kid:'test'})+'.'+b64(payload);
    return input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
  };
  const sample=original.items.find(i=>i.kind==='epic'&&/^[^",\n]+$/.test(i.title));
  const changedTitle=sample.title+' (teste)';
  const owner={nome:'Pseudônimo de teste',github:'conta-teste',agente:'Assistente de testes',credito:'sim'};
  const listed=[publicCredit(owner)];
  let merged=info.edition!==initialEdition,matching=true,choice='não',roster=[],before=[];
  const remote=async (url,options)=>{
    assert.equal(options.redirect,'manual');
    if(url===issuer+'/.well-known/jwks')return Response.json({keys:[jwk]});
    if(url==='https://api.github.com/repos/'+repo+'/git/ref/heads/main')return Response.json({object:{sha:stale?'9'.repeat(40):sha}});
    const prior='0'.repeat(40);
    if(url==='https://api.github.com/repos/'+repo+'/commits/'+sha+'/pulls')return Response.json(merged?[{
      merged_at:'2026-01-02T12:00:00Z',merge_commit_sha:sha,base:{sha:prior,ref:'main',repo:{full_name:repo}},
      user:{login:matching?owner.github:'outra-conta',type:'User'},body:formatIdentity({...owner,credito:choice})
    }]:[]);
    if(url==='https://raw.githubusercontent.com/'+repo+'/'+sha+'/contribuidores.json')return Response.json(roster);
    if(url==='https://raw.githubusercontent.com/'+repo+'/'+prior+'/contribuidores.json')return Response.json(before);
    const base='https://raw.githubusercontent.com/'+repo+'/'+sha+'/dados/';
    assert.ok(url.startsWith(base),url);
    const file=url.slice(base.length);
    assert.ok(info.files.some(f=>f.file===file));
    accesses++;
    let csv=await readFile('dados/'+file,'utf8');
    if(file==='epicos.csv'&&run>1)csv=broken?'inválido':csv.replace(sample.title,()=>changedTitle);
    return new Response(csv);
  };
  const guide=await readFile('dados/LEIA-ME.md');
  const sync=token=>syncGithub(db,token,guide,remote);
  for(const token of ['',signToken({event_name:'pull_request'}),signToken({exp:now-1}),signToken({repository:'other/test'}),signToken({repository_id:'1494609585'}),signToken({repository_owner_id:'652000'}),signToken({ref:'refs/heads/other'}),signToken().slice(0,-12)+'abcdefgh1234'])
    assert.equal((await sync(token)).status,403);
  assert.equal(accesses,0);
  const reply=await mf.dispatchFetch('https://test.invalid/api/github/sync',{
    method:'POST',headers:{'X-Gov-Git-Identity':signToken()}
  });
  const first={status:reply.status,...await reply.json()};
  assert.deepEqual(first,{status:200,changed:true,commit:sha,edition:info.edition,items:original.items.length});
  assert.equal((await sync(signToken())).changed,false);
  assert.equal(accesses,10);
  assert.equal((await api('dados/manifesto.json')).commit,sha);
  assert.equal((await api('agentes.json')).repositorio,'https://github.com/'+repo);
  assert.match(await (await get('agentes/')).text(),/gov-git\/compare/);
  assert.equal((await api('agentes.json')).estado,'ativo');
  sha='2'.repeat(40);run=2;roster=listed;
  merged=false;
  assert.equal((await sync(signToken())).status,422);
  merged=true;matching=false;choice='sim';
  assert.equal((await sync(signToken())).status,422);
  matching=true;choice='não';
  assert.equal((await sync(signToken())).status,422);
  choice='sim';
  assert.deepEqual(await api('contribuidores.json'),[]);
  assert.equal((await sync(signToken({repository_id:'26'}))).status,403);
  assert.equal((await sync(signToken({run_number:'1'}))).status,409);
  broken=true;
  assert.equal((await sync(signToken())).status,422);
  broken=false;stale=true;
  assert.equal((await sync(signToken())).status,409);
  assert.deepEqual(await api('acervo.json'),original);
  assert.equal((await api('dados/manifesto.json')).commit,first.commit);
  stale=false;
  const delivered=await mf.dispatchFetch('https://test.invalid/api/github/sync',{
    method:'POST',headers:{'X-Gov-Git-Identity':signToken()}
  });
  const next={status:delivered.status,...await delivered.json()};
  assert.deepEqual(await api('contribuidores.json'),listed);
  const updated=await (await get('agentes')).text();
  assert.ok(updated.includes(owner.nome));
  assert.ok(updated.includes('https://github.com/'+owner.github));
  assert.equal(next.status,200);
  assert.notEqual(next.edition,info.edition);
  const manifest=await api('dados/manifesto.json');
  assert.equal(manifest.edition,next.edition);
  assert.equal(manifest.commit,sha);
  assert.equal(await catalogAccess(db,original,info.edition,true),null);
  assert.equal(await db.prepare('SELECT edition FROM catalog_active').first('edition'),next.edition);
  const current=await api('acervo.json');
  assert.ok(current.items.some(i=>i.title===changedTitle));
  const archive=unzipSync(new Uint8Array(await (await get('dados/acervo-csv.zip')).arrayBuffer()));
  assert.deepEqual(JSON.parse(Buffer.from(archive['manifesto.json'])),manifest);
  const csv=await (await get('dados/epicos.csv')).text();
  assert.ok(csv.includes(changedTitle));
  assert.equal(Buffer.from(archive['epicos.csv']).toString(),csv);
  assert.equal(archive['contribuidores.json'],undefined);
  assert.ok(!JSON.stringify(current).includes(owner.nome));
  sha='3'.repeat(40);run=3;roster=[];before=listed;choice='retirar';
  const removed=await sync(signToken());
  assert.equal(removed.status,200);
  assert.equal(removed.edition,next.edition);
  assert.deepEqual(await api('contribuidores.json'),[]);
  assert.ok(!(await (await get('agentes')).text()).includes(owner.nome));
  assert.equal(await db.prepare('SELECT choice FROM votes WHERE material=?').bind(id).first('choice'),1);
});
