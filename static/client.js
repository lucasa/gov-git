import {applyBatch,emptyProfile,emptySnapshot,libraryRows,materialKey,check} from '../shared/community.mjs';
import {categories} from '../public/suggestion-model.js';

const storageKey='gov.git:'+location.pathname+':draft-v1';
let catalog,community,profile=emptyProfile(),mine=profile,changes=[],connected=false,warning='';
const participation={items:{}};
const batch=entries=>({version:1,sequence:profile.sequence+1,changes:entries});
const endpoint='./participar-api/';
const library=()=>libraryRows(catalog,community,mine);
const pendingNote='Rascunho salvo neste navegador. Revise em Participar.';
const label=p=>({invite:p.actor+' · '+p.kind,comment:'Comentário',basis:'Fundamento · '+p.kind,evidence:'Evidência · '+p.title})[p.type];

function refresh(){
  const items=structuredClone(mine.items);
  for(const state of Object.values(items)){
    for(const p of state.posts){p.label=label(p)+' · Rascunho';p.draft=true;}
  }
  for(const {type,item,value:p} of community.records){
    if(type!=='post')continue;
    const state=items[item]??={priority:false,adjustment:null,posts:[]};
    state.posts.push({...p,label:label(p),support:Boolean(mine.support[item+'|'+p.id]),
      count:community.totals.invites[item+'|'+p.id]||0});
  }
  participation.items=items;
}
async function init(initial){
  catalog=initial;
  try{
    const response=await fetch('./comunidade.json',{cache:'no-cache'});
    check(response.ok);
    community=await response.json();
  }catch{
    warning='Não foi possível carregar os totais públicos. Tente recarregar a página.';
    community={...emptySnapshot(),settings:{participation:false,quorum:1,threshold:60},unavailable:true};
  }
  if(community.settings.participation){
    try{
      const r=await fetch(endpoint+'minha',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)});
      if(r.ok){profile=await r.json();connected=true;}
    }catch{warning='O serviço de participação está indisponível.';}
  }
  mine=profile;
  try{
    const stored=JSON.parse(localStorage.getItem(storageKey)||'[]');
    if(stored.length){
      mine=applyBatch(catalog,profile,batch(stored));changes=stored;
    }
  }catch{warning='O rascunho não pôde ser carregado. Confira o armazenamento do navegador e a edição dos dados.';}
  refresh();
}
function append(change){
  const next=changes.filter(c=>!(['vote','support','adjustment','priority'].includes(change.type)&&
    change.type===c.type&&change.item===c.item&&(c.type!=='support'||c.value.id===change.value.id)));
  next.push(change);
  const updated=applyBatch(catalog,profile,batch(next));
  try{localStorage.setItem(storageKey,JSON.stringify(next));}
  catch{throw new Error('O navegador bloqueou o armazenamento. Não foi possível salvar.');}
  changes=next;mine=updated;refresh();
}
function save(item,change){
  if('priority' in change)append({item,type:'priority',value:change.priority});
  else if('adjustment' in change)append({item,type:'adjustment',value:change.adjustment});
  else{
    const previous=participation.items[item]?.posts||[];
    if(change.posts.length>previous.length){
      const {label,...value}=change.posts.at(-1);
      append({item,type:'post',value});
    }else{
      const post=change.posts.find((p,i)=>p.support!==previous[i].support);
      check(post&&!post.draft,'Aguarde a publicação do convite para apoiá-lo.');
      append({item,type:'support',value:{id:post.id,choice:post.support}});
    }
  }
}

export async function request(path,data){
  if(path==='session')return {signedIn:false,admin:false};
  if(path==='interview')return {mode:'manual'};
  if(path==='email/status')return {enabled:false};
  if(path==='participation')return participation;
  if(path==='suggestions'&&data){
    append({type:'suggestion',value:data});
    return {id:mine.suggestions.length};
  }
  if(path.startsWith('suggestions?')){
    const kind=new URLSearchParams(path.split('?')[1]).get('kind');
    return {rows:mine.suggestions.filter(s=>!kind||kind===s.kind).reverse(),more:false};
  }
  if(path.startsWith('library/')&&community.unavailable)throw new Error(warning);
  if(path==='library/suggest'){
    const value={stance:'contexto',...data};
    check(!library().some(r=>r.key===materialKey(value)),'Este link já está na biblioteca.');
    append({type:'material',value});return;
  }
  if(path==='library/vote'){
    const row=library().find(r=>r.id===data.id);
    check(row&&!row.draft,'Aguarde a publicação para votar.');
    append({type:'vote',item:row.key,value:data.choice});return;
  }
  if(path.startsWith('library/'))return {...community.settings,rows:library().filter(r=>r.theme===path.slice(8))};
  throw new Error('Recurso indisponível na edição estática.');
}
export function emailAction(){throw new Error('E-mail não habilitado.');}
function counts(id){
  if(community.unavailable)return warning;
  const {priorities,adjustments}=community.totals;
  return (priorities[id]||0)+' apoios · '+(adjustments[id]||0)+' pedidos de ajuste publicados';
}
const descriptions={priority:'Prioridade',adjustment:'Ajuste',post:'Publicação',support:'Apoio a convite',vote:'Voto na biblioteca',material:'Material',suggestion:'Sugestão'};
function describe(c){
  const v=c.value;
  if(c.type==='post')return label(v)+' · '+[v.text,v.actor,v.date,v.link].filter(Boolean).join(' · ');
  if(c.type==='suggestion')return [categories[v.kind],v.title,v.summary,v.person,v.actor,v.text,v.link].filter(Boolean).join(' · ');
  if(c.type==='material')return v.title+' · '+v.url;
  if(c.type==='adjustment')return v?[v.text,v.link].filter(Boolean).join(' · ')||'Solicitar ajuste':'Retirar pedido';
  if(c.type==='vote')return v===1?'Recomendo':v===-1?'Não recomendo':'Retirar voto';
  return (c.type==='support'?v.choice:v)?'Apoiar':'Retirar apoio';
}

function dashboard(root,h){
  const texts=changes.some(c=>['post','material','suggestion'].includes(c.type)||c.type==='adjustment'&&(c.value?.text||c.value?.link));
  const settings=community.settings;
  const resources=new Map(library().map(row=>[row.key,row.title]));
  const cards=changes.map((c,i)=>{
    const target=catalog.items.find(r=>r.id===c.item)?.title||resources.get(c.item)||'';
    return `<article class="post"><small>${descriptions[c.type]} · ${h(target)}</small>
      <p>${h(describe(c))}</p><button class="button compact" data-remove="${i}">Descartar</button></article>`;
  }).join('');
  const suggestions=community.records.filter(r=>r.type==='suggestion').map(({value:v})=>
    `<article class="post"><small>${h(categories[v.kind])}</small><h3>${h(v.title)}</h3><p>${h(v.summary)}</p>
      ${v.link?`<a href="${h(v.link)}" rel="noreferrer" target="_blank">Ver fonte</a>`:''}</article>`).join('');
  root.innerHTML=`<section class="participation"><p class="eyebrow">Gov.git · Participação</p><h1>Minhas contribuições</h1>
    <p>O quadro exibe os totais publicados no Git. Seus rascunhos ficam neste navegador até você enviá-los ou descartá-los. Evite dispositivos compartilhados.</p>
    ${settings.participation?connected?'<p>Sessão autenticada · <a href="./oauth2/sign_out">Sair</a></p>':'<p><a class="button primary" href="./oauth2/start?rd='+encodeURIComponent(location.pathname+'#/participar')+'">Entrar para enviar</a></p>':
      '<p class="privacy">Os envios estão desativados nesta edição. Você pode preparar rascunhos e propor mudanças nos CSVs pelo editor. Os votos locais ficam fora da contagem pública.</p>'}
    <p role="alert">${h(warning)}</p>
    ${connected?'<p>O servidor usa sua conta para manter um voto vigente por item. No Git entram os totais. Com poucos votos, mudanças nos totais podem revelar uma escolha.</p>':''}
    <h2>Rascunhos (${changes.length})</h2>
    ${cards||'<p>Nenhuma alteração pendente. <a href="#/">Explorar o quadro</a></p>'}
    ${changes.length?`<details><summary>Conferir todos os campos do envio</summary><pre></pre></details>
    ${texts?'<p class="privacy"><label><input type="checkbox" id="consent-public">Autorizo a publicação dos textos, links e sugestões acima em um PR público. Revisei os dados pessoais. O histórico poderá permanecer disponível mesmo se o PR for recusado.</label></p>':''}
    <div class="draft-actions">${connected?'<button type="button" class="button primary" id="send">Enviar para curadoria</button>':''}
    <button class="button" id="clear">Descartar todos</button></div>`:''}
    <p role="status"></p>
    <h2>Propostas da comunidade</h2>${suggestions||'<p>Ainda não há sugestões publicadas.</p>'}
    <p>A curadoria verifica as fontes antes de incorporar uma proposta ao quadro de ações federais.</p>
    <a href="./editor/">Editar o acervo</a> · <a href="./comunidade.json">Conferir totais públicos</a> · <a href="./agentes/">Contribuir por PR</a></section>`;
  const pre=root.querySelector('pre');
  if(pre)pre.textContent=JSON.stringify(batch(changes),null,2);
  function update(next){
    if(next.length)localStorage.setItem(storageKey,JSON.stringify(next));
    else localStorage.removeItem(storageKey);
    changes=next;mine=next.length?applyBatch(catalog,profile,batch(next)):profile;refresh();dashboard(root,h);
  }
  for(const button of root.querySelectorAll('[data-remove]'))button.onclick=()=>update(changes.filter((_,i)=>i!==Number(button.dataset.remove)));
  const clear=root.querySelector('#clear');
  if(clear)clear.onclick=()=>{if(confirm('Descartar os rascunhos deste navegador?'))update([]);};
  const send=root.querySelector('#send');
  if(send)send.onclick=async()=>{
    const consent=Boolean(root.querySelector('#consent-public')?.checked);
    const notice=root.querySelector('[role=alert]');
    if(texts&&!consent){notice.textContent='Confira e autorize os campos públicos antes de enviar.';return;}
    const sent=changes;
    root.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      const res=await fetch(endpoint+'envios',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({batch:batch(sent),consent})});
      check(res.ok,res.status===409?'A conta foi atualizada. Recarregue e confira o envio.':'Falha no envio. Confira sua sessão.');
      profile=await res.json();
      if(sent===changes&&root.contains(send)){
        update([]);root.querySelector('[role=status]').textContent='Envio recebido. A publicação depende da revisão do lote.';
      }else {
        changes=changes.filter(c=>!sent.includes(c));
        localStorage.setItem(storageKey,JSON.stringify(changes));
        location.reload();
      }
    }catch(e){notice.textContent=e.message;root.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };
}
export const flat={init,save,counts,dashboard,pendingNote};
