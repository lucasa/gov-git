import {agentInfo,agentsPage,machineIndex} from '../shared/agents.mjs';
import seed from '../dist/acervo.json';
import {syncGithub} from './github.js';
import {catalogAccess} from './catalog.js';
import {categories,acceptsParent} from '../public/suggestion-model.js';

function index(catalog,edition){
  const items=new Map(catalog.items.map(i=>[i.id,i]));
  const libraries=new Set(catalog.themes.map(t=>t.id));
  for(const item of items.values())if(item.kind==='epic')libraries.add('epico-'+item.id);
  return {catalog,items,libraries,edition};
}
const bundled=index(seed,CATALOG_EDITION);
let cached;
async function active(db) {
  const remote=await db.prepare('SELECT edition FROM github_catalog WHERE id=1').first();
  if(!remote)return bundled;
  if(cached?.edition===remote.edition)return cached;
  const [current,rows]=await db.batch([
    db.prepare('SELECT edition,metadata FROM catalog_active WHERE id=1'),
    db.prepare('SELECT data FROM catalog_items WHERE edition=(SELECT edition FROM catalog_active WHERE id=1) ORDER BY position')
  ]);
  const {metadata,edition}=current.results[0];
  cached=index({...JSON.parse(metadata),items:rows.results.map(row=>JSON.parse(row.data))},edition);
  return cached;
}

async function hash(value) {
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(msg='Confira os dados.',code=400)=>json({error:msg},code);
const validLink=url=>{
  if(typeof url!=='string'||url.length>2048||!URL.canParse(url))return false;
  const u=new URL(url);
  return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;
};
function clean(input, catalog) {
  const {kind, themes} = input ?? {};
  if (!Object.hasOwn(categories, kind) || typeof kind !== 'string' || !Array.isArray(themes)
    || themes.length > catalog.themes.length || !themes.every(id => catalog.themes.some(theme => theme.id === id))) return;
  const record = {kind, themes:[...new Set(themes)]};
  for (const [field,max] of Object.entries({title:160,summary:2400,parent:200,person:160,actor:160,link:2048,text:1600})) {
    const value = input[field] ?? '';
    if (typeof value !== 'string' || value.length > max) return;
    record[field] = value.trim();
  }
  if (!record.title || !record.summary || (kind === 'stakeholder' && !record.person)) return;
  if (kind !== 'stakeholder') record.person = '';
  if (record.parent) {
    const parent = catalog.items.find(item=>item.id === record.parent);
    if (!acceptsParent(kind,parent)) return;
    if (!record.themes.length) record.themes = parent.themes;
    if (!record.themes.some(id=>parent.themes.includes(id))) return;
  }
  if (record.link) {
    if (!URL.canParse(record.link)) return;
    const link = new URL(record.link);
    if (!['https:','http:'].includes(link.protocol) || link.username || link.password) return;
    record.link = link.href;
  }
  return record;
}

async function suggestions(db,owner,url,data,{catalog}){
  if(!data){
    const kind=url.searchParams.get('kind')||'';
    const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before)||before<1||(kind&&!Object.hasOwn(categories,kind)))return error();
    const queue=url.pathname==='/api/suggestions/queue';
    const filter=queue?'':'owner=? AND ';
    const {results}=await db.prepare(`SELECT id,created,status,details FROM suggestions WHERE ${filter}id<? AND (?='' OR kind=?) ORDER BY id DESC LIMIT 26`)
      .bind(...(queue?[]:[owner]),before,kind,kind).all();
    return json({more:results.length>25,rows:results.slice(0,25).map(({details,...meta})=>({...JSON.parse(details),...meta}))});
  }
  if(url.pathname.endsWith('/queue'))return error('Método indisponível.',405);
  const record=clean(data,catalog);
  if(!record)return error('Confira título, resumo, categoria, vínculo, temas e fonte.');
  const details=JSON.stringify(record);
  const digest=await hash(details);
  const existing=await db.prepare('SELECT id,status FROM suggestions WHERE owner=? AND digest=?').bind(owner,digest).first();
  if(existing)return json(existing);
  const recent=await db.prepare('SELECT COUNT(*) AS n FROM suggestions WHERE owner=? AND created>?').bind(owner,new Date(Date.now()-60000).toISOString()).first();
  if(recent.n>=10)return error('Aguarde um minuto para enviar outra sugestão.',429);
  await db.prepare('INSERT OR IGNORE INTO suggestions(owner,digest,kind,created,details) VALUES(?,?,?,?,?)')
    .bind(owner,digest,record.kind,new Date().toISOString(),details).run();
  return json(await db.prepare('SELECT id,status FROM suggestions WHERE owner=? AND digest=?').bind(owner,digest).first(),201);
}
async function library(db,owner,key,data,admin,{edition,libraries}){
  if(!data){
    const settings=await db.prepare('SELECT threshold,quorum FROM settings WHERE id=1').first();
    if(key==='settings')return json({...settings,editable:admin});
    if(!libraries.has(key))return error('Biblioteca não encontrada.',404);
    const {results}=await db.prepare(`SELECT m.id,m.title,m.url,m.format,m.stance,COUNT(v.choice) AS total,
       COUNT(CASE WHEN v.choice=1 THEN 1 END) AS yes,
       COALESCE(MAX(CASE WHEN v.owner=? THEN v.choice END),0) AS mine
       FROM materials m LEFT JOIN votes v ON v.material=m.id WHERE m.theme=? AND (m.catalog_edition IS NULL OR m.catalog_edition=?)
       GROUP BY m.id ORDER BY yes DESC,total,m.id DESC`).bind(owner,key,edition).all();
    const rows=results.map(r=>({...r,published:r.total>=settings.quorum && r.yes*100>settings.threshold*r.total}));
    return json({...settings,rows});
  }
  if(key==='settings'){
    if(!admin)return error('Apenas a administração pode alterar estes critérios.',403);
    const {threshold,quorum}=data;
    if(!Number.isInteger(threshold)||threshold<0||threshold>100||!Number.isInteger(quorum)||quorum<1||quorum>10000)return error();
    await db.prepare('UPDATE settings SET threshold=?,quorum=? WHERE id=1').bind(threshold,quorum).run();
  } else if(key==='vote'){
    const {id,choice}=data;
    if(!Number.isSafeInteger(id)||![-1,0,1].includes(choice)||!await db.prepare('SELECT id FROM materials WHERE id=? AND (catalog_edition IS NULL OR catalog_edition=?)').bind(id,edition).first())return error();
    if(choice===0)await db.prepare('DELETE FROM votes WHERE material=? AND owner=?').bind(id,owner).run();
    else await db.prepare('INSERT INTO votes(material,owner,choice) VALUES(?,?,?) ON CONFLICT(material,owner) DO UPDATE SET choice=excluded.choice').bind(id,owner,choice).run();
  } else if(key==='suggest'){
    const {theme,format,stance='contexto',title,url}=data;
    if(!libraries.has(theme)||!['tese','antitese','sintese','contexto'].includes(stance)||!['Leitura','Vídeo'].includes(format)
      ||typeof title!=='string'||!title.trim()||title.length>160||!validLink(url))return error('Confira o título, o formato e o link.');
    const saved=await db.prepare('INSERT OR IGNORE INTO materials(theme,format,title,url,stance) VALUES(?,?,?,?,?)')
      .bind(theme,format,title.trim(),new URL(url).href,stance).run();
    if(!saved.meta.changes)return error('Este link já está na votação desta biblioteca.',409);
  } else return error('Biblioteca não encontrada.',404);
  return json({ok:true});
}
function validatePost(post){
  return post && typeof post==='object' && typeof post.id==='string' && /^[a-f0-9-]{36}$/.test(post.id)
    && ['basis','invite','comment','evidence'].includes(post.type) && typeof post.label==='string'
    && (!post.link||validLink(post.link)) && Object.entries(post).every(([k,v])=>
      k==='support'?typeof v==='boolean':['type','id','label','actor','date','title','kind','link','text'].includes(k)
      && typeof v==='string'&&v.length<=(k==='link'?2048:k==='text'?1600:260));
}
async function participate(db,owner,data,{items}){
  if(!data){
    const {results}=await db.prepare('SELECT item,revision,data FROM participation WHERE owner=?').bind(owner).all();
    return json({items:Object.fromEntries(results.map(r=>[r.item,{...JSON.parse(r.data),revision:r.revision}]))});
  }
  const {id,revision,priority,adjustment,posts}=data;
  if(!items.has(id)||typeof priority!=='boolean'||!Number.isSafeInteger(revision)||revision<0||
    !Array.isArray(posts)||!posts.every(validatePost)|| (adjustment!==null && (typeof adjustment?.text!=='string'||adjustment.text.length>1600||
    (adjustment.link&&!validLink(adjustment.link)))))return error();
  const state=JSON.stringify({priority,adjustment:adjustment&&{text:adjustment.text,link:adjustment.link||''},posts});
  const now=new Date().toISOString();
  const saved=revision===0
    ?await db.prepare('INSERT OR IGNORE INTO participation(owner,item,revision,data,updated) VALUES(?,?,1,?,?)').bind(owner,id,state,now).run()
    :await db.prepare('UPDATE participation SET revision=revision+1,data=?,updated=? WHERE item=? AND owner=? AND revision=?').bind(state,now,id,owner,revision).run();
  return saved.meta.changes?json({revision:revision+1}):error('Houve outra alteração. Recarregue a página antes de salvar.',409);
}
async function handle(req,env){
  const db=env.DB;
  const url=new URL(req.url),path=url.pathname;
  if(!['GET','HEAD','POST'].includes(req.method))return error('Método inválido.',405);
  if(['/agentes','/agentes/','/agentes.json','/llms.txt','/contribuidores','/contribuidores.json'].includes(path)){
    if(req.method==='POST')return error('Contribuições de agentes são recebidas por pull request.',405);
    if(path==='/contribuidores')return new Response(null,{status:302,headers:{Location:'/agentes#contribuidores'}});
    const people=path==='/agentes'||path==='/agentes/'||path==='/contribuidores.json';
    const sync=await db.prepare(`SELECT ${people?'bytes':'1'} FROM github_files WHERE name='contribuidores.json'`).first();
    const credits=sync?.bytes?JSON.parse(new TextDecoder().decode(new Uint8Array(sync.bytes))):[];
    const plain=path==='/llms.txt';
    const isJson=path.endsWith('.json');
    let body;
    if(path==='/contribuidores.json')body=JSON.stringify(credits);
    else {
      const info=agentInfo((await active(db)).catalog,Boolean(sync));
      body=plain?machineIndex(info):isJson?JSON.stringify(info):agentsPage(info,credits);
    }
    return new Response(req.method==='HEAD'?null:body,{headers:{
      'Content-Type':(plain?'text/plain':isJson?'application/json':'text/html')+'; charset=utf-8',
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    }});
  }
  if(path!=='/acervo.json'&&!path.startsWith('/api/')){
    const file=Object.hasOwn(assets,path==='/'?'/index.html':path)?assets[path==='/'?'/index.html':path]:null;
    if(!file||req.method==='POST')return error('Página não encontrada.',404);
    const [mime,base64,hash]=file;
    const updated=path.startsWith('/dados/')?await db.prepare('SELECT bytes,sha256 FROM github_files WHERE name=?').bind(path.slice(7)).first():null;
    const etag=updated?.sha256??hash;
    const headers={'Content-Type':mime,'Cache-Control':'private, no-cache','ETag':'"'+etag+'"','X-Content-Type-Options':'nosniff',
     'Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"};
    if(path.endsWith('.csv')||path.endsWith('.zip')) headers['Content-Disposition']='attachment; filename="'+path.split('/').at(-1)+'"';
    if(req.headers.get('If-None-Match')===headers.ETag)return new Response(null,{status:304,headers});
    return new Response(req.method==='HEAD'?null:updated?new Uint8Array(updated.bytes):Uint8Array.from(atob(base64),s=>s.charCodeAt(0)),{headers});
  }
  if(path==='/api/interview'&&req.method==='GET')return json({mode:'manual'});
  if(path==='/api/email/status'&&req.method==='GET')return json({enabled:false});
  if(path==='/acervo.json'&&req.method==='GET'){
    const version=await active(db);
    if(version!==bundled)return json(version.catalog);
    const local=await catalogAccess(db,seed,CATALOG_EDITION,true);
    return json(local ?? (await active(db)).catalog);
  }
  if(path==='/api/github/sync'&&req.method==='POST'){
    const guide=Uint8Array.from(atob(assets['/dados/LEIA-ME.md'][1]),c=>c.charCodeAt(0));
    const {status,...result}=await syncGithub(db,req.headers.get('X-Gov-Git-Identity'),guide,fetch,CATALOG_EDITION);
    return json(result,status);
  }
  // Use only identity headers supplied by the Sites gateway. No client-provided role.
  const id=req.headers.get('oai-authenticated-user-id');
  const owner=id?await hash(id):'';
  const email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const admin=Boolean(owner && email && env.LEAN_ADMIN_EMAIL && email===env.LEAN_ADMIN_EMAIL.trim().toLowerCase());
  if(path==='/api/session' && req.method==='GET')return json({signedIn:Boolean(owner),admin});
  if(path==='/api/suggestions/queue'&&!admin)return error('Acesso restrito à administração.',403);
  let data;
  if(req.method==='POST'){
    if(!owner)return error('Entre no Site para participar.',401);
    if(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return error('Origem inválida.',403);
    const max=path==='/api/participation'?131072:32768;
    if(Number(req.headers.get('Content-Length'))>max)return error('Conteúdo muito extenso.',413);
    const body=await req.text();
    if(body.length>max)return error('Conteúdo muito extenso.',413);
    try{data=JSON.parse(body)}catch{return error()}
    if(!data||typeof data!=='object'||Array.isArray(data))return error();
  }
  if(path==='/api/participation')return owner?participate(db,owner,data,await active(db)):json({items:{}});
  if(['/api/suggestions','/api/suggestions/queue'].includes(path))return owner?suggestions(db,owner,url,data,await active(db)):error('Acesso restrito.',401);
  const match=path.match(/^\/api\/library\/([a-z0-9-]+)$/);
  if(match){
    let version=await active(db);
    if(version===bundled){await catalogAccess(db,seed,CATALOG_EDITION);version=await active(db);}
    return library(db,owner,match[1],data,admin,version);
  }
  return error('Rota não encontrada.',404);
}
export default {
  async fetch(req,env){
    try {return await handle(req,env);}
    catch(e){console.error('Gov.git',e.name,e.message.slice(0,160));return error('Serviço indisponível. Tente novamente.',503);}
  }
};
