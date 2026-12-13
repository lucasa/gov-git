import {zipSync} from 'fflate';
import {parseTable,columns,assemble} from '../shared/schema.mjs';
import {importBatch} from './catalog.js';

import {readCredits,verifyPR} from '../shared/contributions.mjs';
import {repoName as repository,repoId as expectedRepoId,ownerId,initialCommit,initialEdition} from '../shared/repository.mjs';

const ref='refs/heads/main';
const workflow=repository+'/.github/workflows/sincronizar.yml@'+ref;
const issuer='https://token.actions.githubusercontent.com';
const encode=s=>new TextEncoder().encode(s);
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)));
const sha256=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),a=>a.toString(16).padStart(2,'0')).join('');
const requestOptions={redirect:'manual',headers:{'User-Agent':'GovGit-Catalog/1.0'}};
async function get(url,remote){
  const response=await remote(url,{...requestOptions,signal:AbortSignal.timeout(14000)});
  if(!response.ok)throw new Error('Fonte GitHub indisponível ('+response.status+')');
  return response;
}

// Only a short-lived identity from our exact production workflow may trigger a pull.
// Neither the source URL, branch nor the data comes from the client.
export async function verifiedRun(token,remote=fetch) {
  if(!token || token.length>12000)return;
  let header,claims,signature;
  const parts=token.split('.');
  if(parts.length!==3)return;
  try {header=parse(parts[0]);claims=parse(parts[1]);signature=decode(parts[2]);}catch{return;}
  const now=Math.floor(Date.now()/1000);
  if(header?.alg!=='RS256'||typeof header.kid!=='string'||claims?.iss!==issuer||
    claims.aud!=='gov-git-catalog'||claims.repository!==repository||claims.repository_owner_id!==ownerId||
    claims.repository_visibility!=='public'||claims.repository_id!==expectedRepoId||claims.ref!==ref||
    claims.workflow_ref!==workflow||claims.workflow_sha!==claims.sha||! /^[a-f0-9]{40}$/.test(claims.sha)||
    !['push','schedule','workflow_dispatch'].includes(claims.event_name)||
    !Number.isSafeInteger(Number(claims.run_number))||Number(claims.run_number)<1||
    !Number.isSafeInteger(claims.exp)||!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.nbf)||
    claims.nbf>now+10||claims.exp<=now||claims.iat>now+10||claims.iat<now-600||claims.exp>now+620)return;
  const keys=await (await get(issuer+'/.well-known/jwks',remote)).json();
  const jwk=keys.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&k.use==='sig');
  if(!jwk)return;
  const algorithm={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
  const key=await crypto.subtle.importKey('jwk',jwk,algorithm,false,['verify']);
  if(await crypto.subtle.verify(algorithm,key,signature,encode(parts[0]+'.'+parts[1])))return claims;
}

async function bytes(response){
  const reader=response.body.getReader();
  const chunks=[];
  let length=0;
  try {
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      length+=part.value.length;
      if(length>512*1024)throw new Error('CSV maior que 512 KiB');
      chunks.push(part.value);
    }
  } finally {await reader.cancel();}
  const result=new Uint8Array(length);
  let i=0;
  for(const c of chunks){result.set(c,i);i+=c.length;}
  return result;
}

const api='https://api.github.com/repos/'+repository;
async function creditsAt(sha,remote){
  const source=await get('https://raw.githubusercontent.com/'+repository+'/'+sha+'/contribuidores.json',remote);
  return new TextDecoder('utf-8',{fatal:true}).decode(await bytes(source));
}

async function approvedCredits(sha,previous,edition,bootstrapEdition,remote){
  const after=await creditsAt(sha,remote);
  const credits=readCredits(after);
  // Only the unchanged public seed with an empty roster may initialize a new repo without a PR.
  if(!previous && sha===initialCommit && edition===initialEdition && edition===bootstrapEdition && !credits.length)return credits;
  const prs=await (await get(api+'/commits/'+sha+'/pulls',remote)).json();
  const merged=prs.find(pr=>pr.merged_at && pr.merge_commit_sha===sha && pr.base?.ref==='main'
    && pr.base?.repo?.full_name===repository && /^[a-f0-9]{40}$/.test(pr.base.sha) && pr.base.sha!==sha);
  if(!merged)throw new Error('Esta revisão exige um pull request integrado à main.');
  // Compare with the actual base of the PR, even if a scheduled check skipped an earlier merge.
  const before=await creditsAt(merged.base.sha,remote);
  verifyPR(merged,before,after);
  return credits;
}

export async function syncGithub(db,token,guide,remote=fetch,bootstrapEdition=null) {
  const claims=await verifiedRun(token,remote);
  if(!claims)return {status:403,error:'Identidade da automação não autorizada.'};
  const {sha,repository_id:repoId}=claims,run=Number(claims.run_number);
  const previous=await db.prepare('SELECT * FROM github_catalog WHERE id=1').first();
  if(previous?.repository_id && previous.repository_id!==repoId)return {status:403,error:'Repositório divergente.'};
  if(previous?.commit_sha===sha)return {status:200,changed:false,commit:sha,edition:previous.edition};
  if(previous && previous.run_number>=run)return {status:409,error:'Execução anterior à edição publicada.'};
  const files={},tables={},manifest=[];
  try {
    // Download immutable blobs in small groups to stay below connection limits.
    const names=Object.keys(columns);
    for(let i=0;i<names.length;i+=4) {
      const batch=await Promise.all(names.slice(i,i+4).map(async key=>{
        const file=key+'.csv';
        const data=await bytes(await get('https://raw.githubusercontent.com/'+repository+'/'+sha+'/dados/'+file,remote));
        return {key,file,data,hash:await sha256(data)};
      }));
      for(const {key,file,data,hash} of batch){
        files[file]=data;
        tables[key]=parseTable(key,data);
        manifest.push({file,rows:tables[key].length,sha256:hash});
      }
    }
    if(Object.values(files).reduce((n,f)=>n+f.length,0)>1024*1024)throw new Error('Edição maior que 1 MiB');
  } catch(e){return {status:422,error:e.message.slice(0,210)};}
  let catalog;
  try {catalog=assemble(tables);}catch(e){return {status:422,error:e.message.slice(0,210)};}
  const edition=await sha256(encode(JSON.stringify({manifest,catalog})));
  let credits;
  try {credits=await approvedCredits(sha,previous,edition,bootstrapEdition,remote);}
  catch(e){return {status:422,error:e instanceof SyntaxError?'Formato de créditos inválido.':e.message.slice(0,210)};}
  const current=await (await get(api+'/git/ref/heads/main',remote)).json();
  if(current?.object?.sha!==sha)return {status:409,error:'A revisão já não é a atual de main.'};
  const info={schemaVersion:catalog.schemaVersion,edition,commit:sha,repository,files:manifest};
  files['manifesto.json']=encode(JSON.stringify(info,null,2)+'\n');
  files['LEIA-ME.md']=guide;
  files['acervo-csv.zip']=zipSync(files,{mtime:new Date(2000,0,1),level:6});
  // Keep credits outside the public policy CSV archive. A removal replaces the whole roster.
  files['contribuidores.json']=encode(JSON.stringify(credits));
  const fileStatements=await Promise.all(Object.entries(files).map(async ([name,data])=>db.prepare(
    'INSERT OR REPLACE INTO github_files (name,bytes,sha256) VALUES(?,?,?)').bind(name,data,await sha256(data))));
  // A concurrent older run fails the CHECK constraint, rolling back the entire D1 batch.
  const revision=db.prepare(`INSERT INTO github_catalog(id,repository_id,commit_sha,run_number,edition,synchronized_at)
    VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      commit_sha=excluded.commit_sha,edition=excluded.edition,synchronized_at=excluded.synchronized_at,
      run_number=CASE WHEN excluded.repository_id=github_catalog.repository_id AND excluded.run_number>github_catalog.run_number
        THEN excluded.run_number ELSE 0 END`).bind(repoId,sha,run,edition,new Date().toISOString());
  await db.batch([revision,...fileStatements,...importBatch(db,catalog,edition,true)]);
  return {status:200,changed:true,commit:sha,edition,items:catalog.items.length};
}
