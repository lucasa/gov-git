// Only the local HTTPS reverse proxy may access this Unix socket.
import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,statSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {readCatalog} from '../scripts/catalog.mjs';
import {readCommunity} from '../scripts/participation.mjs';
import {createLogin} from './login.mjs';
import {editorState,updateEditor} from './editor.mjs';
import {blankLedger,exportBatch,receive} from './ledger.mjs';
import {emptyProfile,check} from '../shared/community.mjs';

const env=process.env;
const {GOV_STATE_DIR:directory,GOV_HMAC_SECRET:secret,GOV_EXPORT_TOKEN:token,GOV_ORIGIN:origin}=env;
check(directory&&resolve(directory)===directory&&!directory.startsWith(process.cwd()+sep)&&directory!==process.cwd()&&
  statSync(directory).isDirectory()&&!(statSync(directory).mode & 0o077),'Use um diretório privado 0700 fora do projeto.');
check(secret?.length>=32&&token?.length>=32&&token!==secret&&origin?.startsWith('https://')&&new URL(origin).origin===origin,
  'Configure origem HTTPS e dois segredos independentes.');
process.umask(0o077);
const file=directory+'/ledger.json';
const source=await readCatalog();
const {catalog}=source;
const login=await createLogin(env);
const community=await readCommunity(catalog);
let state;
try{state=JSON.parse(readFileSync(file,'utf8'));}
catch(e){if(e.code!=='ENOENT')throw e;state=blankLedger();}
const bearer=Buffer.from('Bearer '+token);

const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,data={})=>{res.statusCode=status;res.end(JSON.stringify(data));};
  try{
    const url=new URL(req.url,origin);
    if(req.method==='GET'&&url.pathname==='/participar-api/exportar'){
      const auth=Buffer.from(req.headers.authorization||'');
      if(bearer.length!==auth.length||!timingSafeEqual(bearer,auth))return send(403);
      return send(200,exportBatch(state,Number(url.searchParams.get('after'))));
    }
    const key=await login(req,res,url,send);
    if(!key)return;
    const editorial=url.pathname==='/participar-api/editor';
    if(req.method==='GET'&&editorial)return send(200,editorState(state,key));
    if(req.method==='GET'&&url.pathname==='/participar-api/minha')return send(200,state.accounts[key]??emptyProfile());
    if(req.method!=='POST'||(!editorial&&url.pathname!=='/participar-api/envios'))return send(404);
    if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/json')return send(403);
    const body=[];
    let size=0;
    for await(const part of req){
      size+=part.length;
      if(size>131072)return send(413);
      body.push(part);
    }
    const data=JSON.parse(Buffer.concat(body).toString('utf8'));
    // Single writer. There is no await between checking the revision and renaming.
    const next=editorial?updateEditor(source,state,key,data):receive(catalog,community,state,key,data);
    try{
      writeFileSync(file+'.next',JSON.stringify(next),{mode:0o600,flush:true});
      renameSync(file+'.next',file);
      state=next;
    }catch{return send(503);}
    return send(200,editorial?editorState(state,key):state.accounts[key]);
  }catch(e){send(e.message==='Conflito de versão.'?409:400);}
});
server.listen(directory+'/intake.sock',()=>console.log('Serviço de participação pronto no socket privado.'));
const stop=()=>server.close();
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
