import {createHmac,randomUUID} from 'node:crypto';
import {applyBatch,check,emptyProfile,emptyTotals,libraryRows,publicSnapshot} from '../shared/community.mjs';
import {clean} from '../public/suggestion-model.js';

// This is a private file format. Never expose or commit the ledger itself.
export const blankLedger=()=>({accounts:{},queue:[]});
export function accountKey(secret,issuer,subject){
  check(secret?.length>=32 && issuer && subject,'Identidade indisponível.');
  return createHmac('sha256',secret).update(JSON.stringify([issuer,subject])).digest('hex');
}

export function receive(catalog,community,state,key,{batch,consent}){
  const previous=state.accounts[key]??emptyProfile();
  check(previous.sequence+1===batch?.sequence,'Conflito de versão.');
  const next=applyBatch(catalog,previous,batch);
  const links=new Set(libraryRows(catalog,community,emptyProfile()).map(r=>r.key));
  const pending=[];
  for(const change of batch.changes){
    const {type,item,value}=change;
    if(type==='vote')check(links.has(item),'Material desconhecido.');
    if(type==='support')check(community.records.some(r=>r.type==='post'&&r.item===item&&r.value.type==='invite'&&r.value.id===value.id),'Convite desconhecido.');
    if(type==='suggestion')pending.push({type,value:clean(value,catalog)});
    if(type==='material')pending.push({type,value:{theme:value.theme,title:value.title,url:value.url,format:value.format,stance:value.stance}});
    if(type==='post'){
      // Replace the browser's ID. Do not take attribution or client metadata.
      const post={type:value.type,id:randomUUID(),text:value.text,link:value.link||''};
      if(value.type==='invite'||value.type==='evidence')post.actor=value.actor;
      if(value.type!=='comment')post.kind=value.kind;
      if(value.type==='evidence')Object.assign(post,{date:value.date,title:value.title});
      pending.push({type,item,value:post});
    }
    if(type==='adjustment'&&(value?.text||value?.link)){
      pending.push({type:'post',item,value:{type:'comment',id:randomUUID(),
        text:value.text||'Pedido de ajuste',link:value.link||''}});
    }
  }
  check(!pending.length||consent===true,'Confirme a divulgação do conteúdo no GitHub.');
  // Text enters the moderation queue without a link to the account.
  const profile={...next,suggestions:[],materials:[]};
  for(const r of Object.values(profile.items)){
    r.posts=[];
    if(r.adjustment)r.adjustment={text:'',link:''};
  }
  return {...state,accounts:{...state.accounts,[key]:profile},queue:[...state.queue,...pending]};
}

export function exportBatch(state,after){
  check(Number.isSafeInteger(after)&&after>=0&&after<=state.queue.length,'Cursor inválido.');
  const totals=emptyTotals();
  const increment=(obj,id)=>{obj[id]=(obj[id]||0)+1;};
  for(const profile of Object.values(state.accounts)){
    for(const [id,r] of Object.entries(profile.items)){
      if(r.priority)increment(totals.priorities,id);
      if(r.adjustment)increment(totals.adjustments,id);
    }
    for(const [id,choice] of Object.entries(profile.support))if(choice)increment(totals.invites,id);
    for(const [key,choice] of Object.entries(profile.votes)){
      const counts=totals.votes[key]??={yes:0,no:0};
      if(choice===1)counts.yes++;else if(choice===-1)counts.no++;
    }
  }
  const records=state.queue.slice(after,after+100);
  return {version:1,after,cursor:after+records.length,totals,records};
}

export function integrate(catalog,current,delta){
  check(delta.version===1 && delta.after===current.cursor && Array.isArray(delta.records) &&
    delta.records.length<=100 && delta.cursor===delta.after+delta.records.length,'Lote desatualizado ou incompleto.');
  return publicSnapshot(catalog,{version:1,cursor:delta.cursor,totals:delta.totals,records:[...current.records,...delta.records.filter(r=>r.type!=='edit')]});
}
