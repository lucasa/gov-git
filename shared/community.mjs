import {clean} from '../public/suggestion-model.js';
import {librarySeeds} from './library.mjs';

export function check(ok,message='Registro de participação inválido.'){
  if(!ok)throw new Error(message);
}
function fields(value,allowed){
  check(value && typeof value==='object'&&!Array.isArray(value) &&
    Object.keys(value).every(k=>allowed.split(' ').includes(k)),'Revise os campos da contribuição.');
}
function text(value,max=1600,optional=false){
  check(typeof value==='string' && value.length<=max && (optional||value.trim()) &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value),'Confira o texto da contribuição.');
}
function url(value){
  text(value,2048);
  const u=new URL(value);
  check(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password,'Informe um link HTTP ou HTTPS sem credenciais.');
  return u.href;
}
export const materialKey=m=>m.theme+'|'+url(m.url);
export function validateSettings(s){
  fields(s,'threshold quorum participation');
  check(typeof s.participation==='boolean');
  check(Number.isInteger(s.threshold)&&s.threshold>=0&&s.threshold<=100&&
    Number.isInteger(s.quorum)&&s.quorum>=1&&s.quorum<=10000,'Percentual ou quórum inválido em portal.json.');
  return s;
}

function validatePost(p){
  fields(p,'id type actor title date kind text link');
  check(typeof p.id==='string'&&/^[a-f0-9-]{36}$/.test(p.id));
  text(p.text,1600,true);
  if(p.link)url(p.link);
  for(const field of ['actor','title','kind','date','link'])if(p[field]!==undefined)text(p[field],2048,true);
  switch(p.type){
    case 'evidence':
      text(p.actor,200); text(p.title,160); text(p.text); url(p.link);
      check(/^\d{4}-\d\d-\d\d$/.test(p.date)&&new Date(p.date).toISOString().startsWith(p.date));
      check(['Proposta','Em andamento','Realizada'].includes(p.kind));break;
    case 'basis':
      check(['Texto','Link','Vídeo'].includes(p.kind));
      if(p.kind==='Texto')text(p.text);else url(p.link);
      break;
    case 'invite':
      text(p.actor,160);check(['Comentar','Contribuir','Assumir um compromisso'].includes(p.kind));break;
    case 'comment':text(p.text);break;
    default:throw new Error('Tipo de comentário inválido.');
  }
}
export function emptyProfile(){
  return {sequence:0,items:{},votes:{},support:{},suggestions:[],materials:[]};
}

export function applyBatch(catalog,profile,batch){
  fields(batch,'version sequence changes');
  check(batch.version===1 && batch.sequence===profile.sequence+1,'O envio precisa seguir a última versão da conta.');
  check(Array.isArray(batch.changes)&&batch.changes.length>0&&batch.changes.length<=150,'Inclua entre 1 e 150 alterações por envio.');
  check(new TextEncoder().encode(JSON.stringify(batch,null,2)).length<=128000,'Divida o envio em arquivos menores.');
  const result=structuredClone(profile);
  result.sequence=batch.sequence;
  for(const change of batch.changes){
    fields(change,'type item value');
    const {type,item,value}=change;
    if(['priority','adjustment','post','support'].includes(type)){
      check(catalog.items.some(i=>i.id===item),'Pauta desconhecida.');
      const record=result.items[item]??={priority:false,adjustment:null,posts:[]};
      if(type==='priority'){
        check(typeof value==='boolean');record.priority=value;
      }else if(type==='adjustment'){
        if(value!==null){
          fields(value,'text link');text(value.text,1600,true);
          if(value.link)url(value.link);
        }
        record.adjustment=value;
      }else if(type==='post'){
        validatePost(value);
        check(!record.posts.some(p=>p.id===value.id),'Comentário repetido.');
        record.posts.push(value);
      }else{
        fields(value,'id choice');
        text(value.id,80);check(typeof value.choice==='boolean');
        result.support[item+'|'+value.id]=value.choice;
      }
    }else if(type==='vote'){
      text(item,2250);check([-1,0,1].includes(value)&&item.includes('|'));
      if(value)result.votes[item]=value;
      else delete result.votes[item];
    }else if(type==='material'){
      fields(value,'theme title url format stance');
      check(catalog.themes.some(t=>t.id===value.theme) || catalog.items.some(i=>i.kind==='epic'&&'epico-'+i.id===value.theme),'Biblioteca desconhecida.');
      check(['Leitura','Vídeo'].includes(value.format)&&['contexto','tese','antitese','sintese'].includes(value.stance));
      text(value.title,160);
      result.materials.push({...value,url:url(value.url)});
    }else if(type==='suggestion'){
      fields(value,'kind themes parent title summary person actor link text');
      const suggestion=clean(value,catalog);
      check(suggestion,'Confira título, resumo, categoria, vínculo, temas e fonte.');
      result.suggestions.push(suggestion);
    }else throw new Error('Operação desconhecida.');
  }
  return result;
}

// Public exports are rebuilt from an allow-list. No account keys or per-person choices.
export const emptyTotals=()=>({priorities:{},adjustments:{},votes:{},invites:{}});
export function emptySnapshot(){
  return {version:1,cursor:0,totals:emptyTotals(),records:[]};
}

export function publicSnapshot(catalog,snapshot){
  fields(snapshot,'version cursor totals records');
  const {cursor,totals,records}=snapshot;
  check(snapshot.version===1&&Number.isSafeInteger(cursor)&&cursor>=0&&Array.isArray(records)&&cursor>=records.length);
  fields(totals,'priorities adjustments votes invites');
  const items=new Set(catalog.items.map(i=>i.id));
  const links=new Set(librarySeeds(catalog).map(materialKey)),invites=new Set(),ids=new Set();
  for(const record of records){
    fields(record,'type item value');
    const {type,item,value}=record;
    check(['post','suggestion','material'].includes(type),'O arquivo público só aceita totais e conteúdo autorizado.');
    check(type==='post'?items.has(item):item===undefined);
    applyBatch(catalog,emptyProfile(),{version:1,sequence:1,changes:[record]});
    if(type==='post'){
      check(!ids.has(value.id),'Publicação repetida.');
      ids.add(value.id);
      if(value.type==='invite')invites.add(item+'|'+value.id);
    }
    if(type==='material')links.add(materialKey(value));
  }
  const count=n=>check(Number.isSafeInteger(n)&&n>=0,'Total de votos inválido.');
  for(const [field,keys] of Object.entries({priorities:items,adjustments:items,invites,votes:links})){
    const values=totals[field];
    check(values&&typeof values==='object'&&!Array.isArray(values));
    for(const [key,n] of Object.entries(values)){
      check(keys.has(key),'Referência pública desconhecida em '+field);
      if(field==='votes'){
        fields(n,'yes no');count(n.yes);count(n.no);
      }else count(n);
    }
  }
  return {version:1,cursor,totals,records};
}

export function libraryRows(catalog,{settings,totals,records},mine){
  const rows=new Map();
  function add(m,draft=false){
    const key=materialKey(m);
    if(rows.has(key))return;
    const {yes,no}=totals.votes[key]??{yes:0,no:0};
    const total=yes+no;
    rows.set(key,{...m,id:rows.size+1,key,yes,total,draft,mine:mine.votes[key]||0,
      published:total>=settings.quorum&&yes*100>total*settings.threshold});
  }
  for(const m of librarySeeds(catalog))add(m);
  for(const r of records)if(r.type==='material')add(r.value);
  for(const m of mine.materials)add(m,true);
  return [...rows.values()].sort((a,b)=>b.yes-a.yes||a.total-b.total||b.id-a.id);
}
