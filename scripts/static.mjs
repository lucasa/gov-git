import {build} from 'esbuild';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {bundleCatalog} from './bundle-catalog.mjs';
import {agentInfo,agentsPage,machineIndex} from '../shared/agents.mjs';
import {readCredits} from '../shared/contributions.mjs';
import {readCommunity} from './participation.mjs';

const out='dist/static';
const text=path=>readFile(path,'utf8');
const put=(path,data)=>writeFile(out+'/'+path,data);
const json=(path,data)=>put(path,JSON.stringify(data,null,2)+'\n');
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const base=(process.env.SITE_URL||'.').replace(/\/$/,'');
if(base!=='.' && !/^https?:\/\/[\w.:-]+(?:\/[\w.~-]+)*$/.test(base))throw new Error('SITE_URL inválida.');
const policy='<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; object-src \'none\'; base-uri \'none\'; form-action \'self\'">';
const page=(html,prefix)=>html.replace('<head>','<head>'+policy).replace(/(href|src)="\/(?!\/)/g,'$1="'+prefix);
const compiled={bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,
  alias:{'csv-parse/sync':'csv-parse/browser/esm/sync'}};

// Only a build output is cleaned. Never copy a Worker, credentials or a local database.
await rm(out,{recursive:true,force:true});
const {catalog,edition}=await bundleCatalog({directory:out,flat:true});
const credits=readCredits(await text('contribuidores.json'));
const community=await readCommunity(catalog);
await json('comunidade.json',community);
await json('contribuidores.json',credits);
for(const path of ['assets','litepaper.md','litepaper.pdf','gov-git-data.zip','style.css','community.css','showcase.css','agents.css','agents.js']){
  await cp('public/'+path,out+'/'+path,{recursive:true});
}
await cp('shared/contributions.mjs',out+'/contributions.js');
await cp('.github/PULL_REQUEST_TEMPLATE.md',out+'/modelo-pr.md');
await put('AGENTS.md',(await text('AGENTS.md')).replaceAll('https://lean-gov.etnodesenvolvimento.chatgpt.site',base)
  .replace('npm test\n','npm run test:static\nnpm test\n'));
await put('.nojekyll','');
await mkdir(out+'/agentes');
await mkdir(out+'/contribuidores');
await mkdir(out+'/editor');
const info=agentInfo(catalog,true,base);
await json('agentes.json',info);
await put('llms.txt',machineIndex(info,base));
await put('agentes/index.html',page(agentsPage(info,credits),'../'));
await put('contribuidores/index.html','<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Contribuidores · Gov.git</title><meta http-equiv="refresh" content="0;url=../agentes/#contribuidores"><a href="../agentes/#contribuidores">Contribuidores</a></html>');
await build({...compiled,entryPoints:['public/app.js'],outfile:out+'/app.js',plugins:[{
  name:'portal-estatico',setup(b){
    b.onResolve({filter:/^\.\/client\.js$/},()=>({path:resolve('static/client.js')}));
    b.onResolve({filter:/^\.\/showcase\.js$/},()=>({path:resolve('ui/showcase.js')}));
  }
}]});
await build({...compiled,entryPoints:['static/editor.js'],outfile:out+'/editor/editor.js'});
await put('editor/index.html',page(await text('static/editor.html'),'../'));
await cp('static/portal.css',out+'/portal.css');
const list=items=>'<ul>'+items.map(i=>`<li><a href="${i.id}/">${escape(i.title)}</a></li>`).join('')+'</ul>';
const recordPage=(title,prefix,html)=>`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${policy}
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} · Gov.git</title>
<link rel="stylesheet" href="${prefix}style.css"></head><body><main class="shell page-intro"><a href="${prefix}">Gov.git</a>
<h1>${escape(title)}</h1>${html}</main></body></html>`;
await mkdir(out+'/pauta');
const epics=catalog.items.filter(i=>i.kind==='epic');
await put('pauta/index.html',recordPage('Épicos federais','../',list(epics)));
const byId=new Map(catalog.items.map(i=>[i.id,i]));
for(const i of catalog.items){
  const parent=byId.get(i.parent);
  const children=catalog.items.filter(child=>child.parent===i.id);
  const html=`<p><a href="../../#/pauta/${i.id}">Explorar no quadro</a> · <a href="../">Todos os épicos</a></p>
    ${parent?`<p>Parte de <a href="../${parent.id}/">${escape(parent.title)}</a></p>`:''}
    <p>${escape(i.actor)} · ${escape(i.stage)} · ${escape(i.instrument)}</p>
    ${i.goal?`<h2>Objetivo</h2><p>${escape(i.goal)}</p>`:''}
    <blockquote>${escape(i.source.quote)}</blockquote><p><a href="${escape(i.source.url)}">${escape(i.source.label)}</a></p>
    ${i.stageRecord?`<p>${escape(i.stageRecord.date)} · <a href="${escape(i.stageRecord.url)}">${escape(i.stageRecord.text)}</a></p>`:''}
    ${children.length?'<h2>Desdobramentos</h2>'+list(children).replaceAll('href="','href="../'):''}`;
  await mkdir(out+'/pauta/'+i.id);
  await put('pauta/'+i.id+'/index.html',recordPage(i.title,'../../',html));
}
const home=page(await text('public/index.html'),'./')
  .replace('href="./agentes"','href="./agentes/"').replace('href="./agentes#','href="./agentes/#')
  .replace('</head>','<link rel="stylesheet" href="./portal.css"></head>')
  .replace('<p class="loading"', '<noscript><a href="./pauta/">Consultar as fichas sem JavaScript</a></noscript><p class="loading"')
  .replace('<a href="#/dados">','<a href="./editor/">Editor de dados</a><a href="./pauta/">Fichas em HTML</a><a href="#/dados">');
await put('index.html',home);
console.log('Gov.git estático ·',catalog.items.length,'fichas ·',edition);
