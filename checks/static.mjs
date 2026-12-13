import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {unzipSync} from 'fflate';
import {prepareFile,validateEdit} from '../static/csv.mjs';
import {parseTable} from '../shared/schema.mjs';
import {accountKey,blankLedger,exportBatch,integrate,receive} from '../server/ledger.mjs';
import {emptyProfile,emptySnapshot,libraryRows,publicSnapshot} from '../shared/community.mjs';

const read=(path)=>readFile('dist/static/'+path,'utf8');
const catalog=JSON.parse(await read('acervo.json'));
const community={...emptySnapshot(),settings:{threshold:60,quorum:1,participation:false}};
const item=catalog.items.find(i=>i.kind==='epic').id;
const material=libraryRows(catalog,community,emptyProfile())[0].key;
const user=n=>accountKey('x'.repeat(40),'https://identity.example.org','example-account-'+n);
const submit=(state,n,sequence,changes,consent=false)=>receive(catalog,community,state,user(n),{batch:{version:1,sequence,changes},consent});

test('O artefato contém páginas para todas as pautas e um manifesto que corresponde ao ZIP',async()=>{
  const names=await readdir('dist/static',{recursive:true});
  assert(!names.some(n=>/(^|\/)(\.env|drizzle|worker|server|node_modules|\.git|\.openai|ledger\.json)/.test(n)));
  const pages=names.filter(n=>/^pauta\/[^/]+\/index\.html$/.test(n));
  assert.equal(pages.length,catalog.items.length);
  for(const i of catalog.items)assert((await read('pauta/'+i.id+'/index.html')).includes('../../#/pauta/'+i.id));
  for(const name of ['index.html','agentes/index.html','editor/index.html']){
    const html=await read(name);
    assert(!/(href|src)="\//.test(html));
    assert.match(html,/Content-Security-Policy/);
  }
  assert.match(await read('index.html'),/\.\/agentes\//);
  assert.match(await read('agentes/index.html'),/\.\.\/#\/pauta\/|\.\.\/agentes.json/);
  assert.doesNotMatch(await read('app.js'),/\.\/api\/(library|session|email|participation)/);
  const zip=unzipSync(await readFile('dist/static/dados/acervo-csv.zip'));
  const manifest=JSON.parse(await read('dados/manifesto.json'));
  assert.deepEqual(JSON.parse(Buffer.from(zip['manifesto.json'])),manifest);
  assert.equal(manifest.files.length,10);
  for(const f of manifest.files){
    assert.equal(createHash('sha256').update(zip[f.file]).digest('hex'),f.sha256);
    assert.deepEqual(Buffer.from(zip[f.file]),await readFile('dados/'+f.file));
  }
  const snapshot=JSON.parse(await read('comunidade.json'));
  assert(!Object.hasOwn(snapshot,'accounts'));
  assert.equal(JSON.parse(await read('agentes.json')).canal,'pull_request');
});

test('Edição preserva as outras linhas, valida vínculos e recusa fórmulas',async()=>{
  const tables={};
  for(const f of JSON.parse(await read('dados/manifesto.json')).files){
    const bytes=await readFile('dados/'+f.file);
    const name=f.file.slice(0,-4);
    tables[name]=parseTable(name,bytes);
  }
  const raw=await readFile('dados/epicos.csv'),file=prepareFile(raw);
  const row={...tables.epicos[0],titulo:'Saúde, "direito"\ne participação'};
  const edited=file.change(0,row);
  assert.equal(validateEdit(tables,'epicos',edited)[0].titulo,row.titulo);
  assert(edited.endsWith(raw.toString().split('\n').slice(2).join('\n')));
  assert.throws(()=>validateEdit(tables,'epicos',file.change(0,{...row,titulo:'=1+1'})),/fórmula/);
  assert.throws(()=>validateEdit(tables,'epicos',file.change(0,{...row,autor_id:'autor-inexistente'})),/Autor desconhecido/);
  const alt=prepareFile(new TextEncoder().encode('id;titulo\r\n1;"Saúde\npública"\r\n2;Antigo\r\n'));
  assert.equal(alt.change(1,{id:'2',titulo:'Um; dois'}),'id;titulo\r\n1;"Saúde\npública"\r\n2;"Um; dois"\r\n');
});

test('Uma conta conta uma vez, inclusive ao trocar e retirar o voto. Os IDs não entram na publicação',()=>{
  const vote=value=>({type:'vote',item:material,value});
  const priority=value=>({type:'priority',item,value});
  let state=submit(blankLedger(),1,1,[vote(1),vote(1),priority(true)]);
  assert.throws(()=>submit(state,1,1,[vote(-1)]),/Conflito/);
  state=submit(state,2,1,[vote(-1),priority(true)]);
  let batch=exportBatch(state,0);
  assert.deepEqual(batch.totals.votes[material],{yes:1,no:1});
  assert.equal(batch.totals.priorities[item],2);
  assert(!JSON.stringify(batch).includes(user(1)));
  assert(!JSON.stringify(batch).includes('example-account'));
  state=submit(state,2,2,[vote(1),priority(false)]);
  state=submit(state,1,2,[vote(0)]);
  batch=exportBatch(state,0);
  assert.deepEqual(batch.totals.votes[material],{yes:1,no:0});
  assert.equal(batch.totals.priorities[item],1);
  assert.throws(()=>submit(state,1,3,[{type:'vote',item:'fake|https://example.org',value:1}]));
  assert.notEqual(user(1),accountKey('x'.repeat(40),'outro','example-account-1'));
});

test('O limiar é estrito e o rascunho local nunca altera os totais',()=>{
  const profile=emptyProfile();profile.votes[material]=1;
  const snapshot=structuredClone(community);
  const readRow=()=>libraryRows(catalog,snapshot,profile).find(r=>r.key===material);
  assert.equal(readRow().total,0);
  snapshot.totals.votes[material]={yes:3,no:2};
  assert.equal(readRow().published,false);
  snapshot.totals.votes[material].yes=4;
  assert.equal(readRow().published,true);
  snapshot.settings.quorum=7;
  assert.equal(readRow().published,false);
});

test('Os textos exigem consentimento. O cursor protege a curadoria e evita duplicações',()=>{
  const msg={type:'post',item,value:{type:'comment',text:'Fonte para análise',id:randomUUID(),link:''}};
  const adjustment={type:'adjustment',item,value:{text:'',link:''}};
  const original=blankLedger();
  assert.throws(()=>submit(original,1,1,[msg]),/divulgação/);
  const state=submit(original,1,1,[msg,adjustment],true);
  const offset=exportBatch(state,0);
  assert.equal(offset.totals.adjustments[item],1);
  assert(!JSON.stringify(offset).includes(msg.value.id));
  assert.deepEqual(state.accounts[user(1)].items[item].posts,[]);
  const next=integrate(catalog,community,offset);
  assert.equal(next.records.length,1);
  assert.throws(()=>integrate(catalog,next,offset),/desatualizado/);
  next.records=[];
  assert.deepEqual(integrate(catalog,next,exportBatch(state,next.cursor)),next);
  assert.throws(()=>publicSnapshot(catalog,{...next,accounts:{}}));
  assert.throws(()=>submit(original,1,1,[{...msg,value:{...msg.value,link:'javascript:alert(1)'}}],true));
});

test('A curadoria separa sugestões, convites e indicações de material do acervo federal',()=>{
  const theme=catalog.themes[0].id;
  const changes=[
    {type:'suggestion',value:{kind:'epic',themes:[theme],title:'Proposta',summary:'Resumo da proposta'}},
    {type:'material',value:{theme,title:'Material',format:'Leitura',url:'https://example.org/',stance:'contexto'}},
    {type:'post',item,value:{type:'invite',id:randomUUID(),actor:'Instituição',kind:'Comentar',text:'',link:''}},
  ];
  const snapshot=integrate(catalog,community,exportBatch(submit(blankLedger(),1,1,changes,true),0));
  assert.equal(snapshot.records.length,3);
  assert(libraryRows(catalog,{...snapshot,settings:community.settings},emptyProfile()).some(r=>r.url==='https://example.org/'&&!r.published));
  assert(!Object.hasOwn(snapshot,'items'));
});
