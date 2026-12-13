import test from 'node:test';
import {unzipSync} from 'fflate';
import {createHash} from 'node:crypto';
import {catalogAccess,importBatch,librarySeeds} from '../worker/catalog.js';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('Gov.git • Worker e D1',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'gov-git',bindings:{LEAN_ADMIN_EMAIL:'owner@example.org'},modules:true,scriptPath:'dist/server/index.js',d1Databases:['DB'],compatibilityDate:'2026-01-01'}]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  const input=JSON.parse(await readFile('dist/acervo.json','utf8'));
  const legacy=librarySeeds(input)[0];
  for(const file of (await readdir('dist/drizzle')).filter(n=>n.endsWith('.sql')).sort()){
    const migration=await readFile('dist/drizzle/'+file,'utf8');
    for(const q of migration.split('--> statement-breakpoint'))await db.prepare(q.trim()).run();
    if(file==='0000_lean_gov.sql'){
      await db.prepare('INSERT INTO materials(id,theme,title,url,format,stance) VALUES(1001,?,?,?,?,?)')
        .bind(legacy.theme,legacy.title,legacy.url,legacy.format,legacy.stance).run();
    }
  }
  const origin='https://test.invalid';
  const send=(path,data=null,who='a',from=origin)=>mf.dispatchFetch(origin+path,{method:data?'POST':'GET',headers:{
    ...(who?{'oai-authenticated-user-id':who,'oai-authenticated-user-email':who==='a'?'owner@example.org':'reader@example.org'}:{}),origin:from,'Content-Type':'application/json'
  },body:data?JSON.stringify(data):undefined});
  const get=async(path,who)=>{const r=await send(path,null,who);assert.equal(r.status,200,path);return r.json()};
  const post=async(path,body,code=200)=>{const r=await send(path,body);assert.equal(r.status,code,path);return r.json()};
  const page=await (await send('/')).text();
  assert.match(page,/Gov\.git/);
  const cat=await get('/acervo.json',null);
  assert.deepEqual(await get('/api/session',null),{signedIn:false,admin:false});
  assert.deepEqual(await get('/api/session','b'),{signedIn:true,admin:false});
  assert.deepEqual(await get('/api/session'),{signedIn:true,admin:true});
  assert.equal((await get('/api/library/settings','b')).editable,false);
  assert.equal((await get('/api/library/settings')).editable,true);
  for(const who of [null,'b']){
    assert.equal((await send('/api/suggestions/queue',null,who)).status,403);
    assert.equal((await send('/api/library/settings',{threshold:0,quorum:1},who)).status,who?403:401);
  }
  assert.equal((await get('/api/library/settings',null)).threshold,60);
  assert.deepEqual(cat,input);
  const info=await get('/dados/manifesto.json',null);
  assert.equal((await db.prepare('SELECT edition FROM catalog_active').first()).edition,info.edition);
  assert.equal(await db.prepare('SELECT catalog_edition FROM materials WHERE id=1001').first('catalog_edition'),info.edition);
  assert.equal(info.files.length,10);
  const download=await send('/dados/acervo-csv.zip',null,null);
  assert.equal(download.headers.get('Content-Type'),'application/zip');
  const archive=unzipSync(new Uint8Array(await download.arrayBuffer()));
  assert.deepEqual(Object.keys(archive).sort(),[...info.files.map(f=>f.file),'manifesto.json','LEIA-ME.md'].sort());
  assert.deepEqual(JSON.parse(Buffer.from(archive['manifesto.json'])),info);
  for(const {file,sha256} of info.files){
    assert.equal(createHash('sha256').update(archive[file]).digest('hex'),sha256);
    const csv=await send('/dados/'+file,null,null);
    assert.match(csv.headers.get('Content-Disposition'),/attachment/);
    const source=await readFile('dados/'+file);
    assert.deepEqual(Buffer.from(archive[file]),source);
    assert.deepEqual(Buffer.from(await csv.arrayBuffer()),source);
  }
  for(const path of ['/index.html','/app.js','/data.js','/assets/temas-direitos.webp','/litepaper.pdf']){
    const r=await send(path);
    assert.equal(r.status,200);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile('public'+path));
  }
  assert.equal((await send('/.openai/hosting.json')).status,404);
  const draft={kind:'epic',themes:[cat.themes[0].id],title:'Sugestão de teste',summary:'Exemplo de resumo'};
  const receipt=await post('/api/suggestions',draft,201);
  assert.deepEqual(await post('/api/suggestions',draft),receipt);
  assert.equal((await get('/api/suggestions/queue')).rows.length,1);
  assert.equal((await get('/api/suggestions','b')).rows.length,0);
  assert.equal((await send('/api/suggestions',draft,null)).status,401);
  assert.equal((await send('/api/suggestions',draft,'a','https://else.invalid')).status,403);
  await post('/api/suggestions',{...draft,link:'javascript:0'},400);
  assert.equal((await send('/api/suggestions',draft,'b')).status,201);
  assert.equal((await get('/api/suggestions/queue')).rows.length,2);
  assert.equal((await get('/api/suggestions')).rows.length,1);
  const item={id:cat.items[0].id,priority:true,adjustment:{text:'Revisar',link:''},posts:[{type:'comment',label:'Comentário',text:'Teste',link:'',id:crypto.randomUUID()}],revision:0};
  await post('/api/participation',item);
  assert.equal((await get('/api/participation')).items[item.id].posts[0].text,'Teste');
  await post('/api/participation',item,409);
  await post('/api/participation',{...item,revision:1,priority:false});
  assert.equal((await get('/api/participation')).items[item.id].priority,false);
  assert.deepEqual((await get('/api/participation','b')).items,{});
  const theme=cat.items[0].themes[0];
  const lib='/api/library/'+theme;
  const {rows}=await get(lib);
  assert.ok(rows.length);
  const id=rows[0].id;
  await post('/api/library/vote',{id,choice:1});
  assert.equal((await get(lib)).rows[0].published,true);
  await post('/api/library/settings',{threshold:60,quorum:2});
  assert.equal((await get(lib)).rows[0].published,false);
  assert.equal((await get(lib,'b')).rows[0].mine,0);
  await post('/api/library/suggest',{theme,title:'Teste',format:'Leitura',url:'https://example.org/'});
  assert.equal((await get(lib)).rows.length,rows.length+1);
  await post('/api/library/vote',{id,choice:0});
  assert.equal((await get(lib)).rows.find(r=>r.id===id).total,0);
  assert.equal((await get('/api/interview')).mode,'manual');
  assert.equal((await get('/api/email/status')).enabled,false);

  // Simulate a new build, including a renamed item, a new epic and a new source.
  await post('/api/library/vote',{id,choice:1});
  const next=structuredClone(cat);
  next.themes[0].label='Revisão de tema';
  next.items[0].title='Título revisto';
  const extra=structuredClone(next.items.find(i=>i.kind==='epic'));
  extra.id='epico-temporario-de-teste';
  extra.source.url='https://example.org/test-seed';
  next.items.push(extra);
  const active=async()=>db.prepare('SELECT edition FROM catalog_active').first('edition');
  const visibleCount=async()=>db.prepare('SELECT COUNT(*) AS n FROM materials WHERE catalog_edition=(SELECT edition FROM catalog_active)').first('n');
  const count=await visibleCount();
  assert.deepEqual(await catalogAccess(db,next,'nova',true),next);
  assert.equal(await active(),'nova');
  assert.equal(await visibleCount(),count+1);
  assert.equal(await db.prepare('SELECT choice FROM votes WHERE material=?').bind(id).first('choice'),1);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM materials WHERE catalog_edition IS NULL').first('n'),1);

  // Returning to an already imported edition must restore the content, with no loss of participation.
  assert.deepEqual(await get('/acervo.json',null),cat);
  assert.equal(await active(),info.edition);
  assert.equal(await visibleCount(),count);
  const restored=await get(lib);
  assert.equal(restored.quorum,2);
  assert.equal(restored.rows.find(r=>r.id===id).mine,1);
  assert.ok(restored.rows.some(r=>r.url==='https://example.org/'));
  assert.equal((await get('/api/suggestions/queue')).rows.length,2);
  assert.equal((await get('/api/participation')).items[item.id].posts[0].text,'Teste');
  const retired=await db.prepare("SELECT id FROM materials WHERE catalog_edition='nova'").first('id');
  await post('/api/library/vote',{id:retired,choice:1},400);

  // A failing statement at the end of a D1 batch must also roll back the upserts.
  await assert.rejects(db.batch([...importBatch(db,next,'falha'),
    db.prepare('INSERT INTO settings(id,threshold,quorum) VALUES (2,1,1)')]),/constraint/i);
  assert.equal(await active(),info.edition);
  assert.equal(await db.prepare("SELECT edition FROM catalog_editions WHERE edition='falha'").first(),null);
  assert.deepEqual(await get('/acervo.json',null),cat);
});

test('A página de dados oferece os dez CSVs e identifica a edição do manifesto',async t=>{
  const info=JSON.parse(await readFile('dist/dados/manifesto.json'));
  const catalog=JSON.parse(await readFile('dist/acervo.json'));
  globalThis.matchMedia=()=>({matches:true});
  t.after(()=>{delete globalThis.matchMedia});
  t.mock.method(globalThis,'fetch',async path=>{
    assert.equal(path,'./dados/manifesto.json');
    return Response.json(info);
  });
  const {dataPage}=await import('../public/data.js');
  globalThis.document={createElement:tag=>{assert.equal(tag,'a');return {};}};
  t.after(()=>{delete globalThis.document});
  const revision={replaceChildren(link){this.textContent=link.textContent;this.href=link.href;}},rows=info.files.map(({file})=>({dataset:{rows:file}}));
  const root={querySelector:()=>revision,querySelectorAll:()=>rows};
  await dataPage(root,catalog);
  if(info.repository)assert.equal(revision.href,'https://github.com/lucasa/gov-git/commit/'+info.commit);
  assert.ok(revision.textContent.includes((info.commit||info.edition).slice(0,10)));
  for(const [i,{file,rows:count}] of info.files.entries()){
    assert.ok(root.innerHTML.includes('href="./dados/'+file+'"'));
    assert.ok(rows[i].textContent.startsWith(count.toLocaleString('pt-BR')+' '));
  }
  for(const path of ['dados/acervo-csv.zip','dados/LEIA-ME.md','acervo.json','dados/manifesto.json']){
    assert.ok(root.innerHTML.includes('href="./'+path+'"'));
  }
});
