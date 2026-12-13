import {connection} from './session.js';
import {columns,parseTable,assemble} from '../shared/schema.mjs';
import {prepareFile,validateEdit} from './csv.mjs';
import {repoName} from '../shared/repository.mjs';

const $=id=>document.getElementById(id);
const titles={temas:'Temas',epicos:'Épicos',trabalhos:'Políticas e trabalhos',tarefas:'Tarefas',
  autores:'Autores',partidos:'Partidos',registros:'Andamentos',evidencias:'Evidências',
  interessados:'Participantes',materiais:'Leituras e vídeos'};
const labels={titulo:'Título',rotulo:'Rótulo',pai_id:'ID do item pai',id:'Identificador',autor_id:'ID do autor',
  url:'Link da fonte',descricao:'Descrição',temas:'Temas separados por |',simbolo:'Símbolo',posicao:'Posição',
  url_apuracao:'Link da apuração',onde_apurar:'Onde apurar',tipo_fonte:'Tipo de fonte',esfera:'Esfera',
  referencia:'Referência',proxima_verificacao:'Próxima verificação',situacao:'Situação',tema_capa:'Tema de capa'};
const options={etapa:'backlog proposto tramitando cancelado rejeitado aprovado',plano:'sim nao',
  tipo_fonte:'protocoladas divulgadas reportadas',esfera:'federal',formato:'Leitura Vídeo',
  natureza:'plano proposicao norma obrigacao controle ato programa parceria',destino:'tema epico'};
const tables={},files={},hashes={};
let account,privateState,saved=false,busy=false;
const returnKey='gov.git:editor:login';
const query=new URLSearchParams(location.search);
let name,index,row,output,dirty=false;
function setOptions(select,entries,value){
  select.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
  select.value=String(value);
}
async function get(path){
  const r=await fetch('../dados/'+path,{cache:'no-cache'});
  if(!r.ok)throw new Error('Não foi possível carregar '+path);
  return r;
}
async function load(){
  const info=await (await get('manifesto.json')).json();
  $('edition').textContent='Edição '+(info.commit||info.edition).slice(0,10);
  await Promise.all(Object.keys(columns).map(async key=>{
    const bytes=new Uint8Array(await (await get(key+'.csv')).arrayBuffer());
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==info.files.find(f=>f.file===key+'.csv')?.sha256)
      throw new Error('Os arquivos são de edições diferentes. Recarregue antes de editar.');
    hashes[key]=info.files.find(f=>f.file===key+'.csv').sha256;
    tables[key]=parseTable(key,bytes);
    files[key]=prepareFile(bytes);
  }));
  assemble(tables);
  name=Object.hasOwn(columns,query.get('file'))?query.get('file'):'epicos';
  setOptions($('file'),Object.entries(titles),name);
  selectFile(Math.max(0,tables[name].findIndex(r=>r.id===query.get('id'))));
  await enableAccount();
  $('workspace').hidden=false;
  $('loading').hidden=true;
}
function selectFile(i){
  const entries=tables[name].map((r,n)=>[n,(n+1)+' · '+(r.titulo||r.nome||r.sigla||r.descricao||r.id)]);
  entries.push([entries.length,'Nova linha']);
  setOptions($('record'),entries,i);
  edit(i);
}
function edit(i,fields={}){
  saved=false;
  index=i;
  $('record').value=String(index);
  const original=tables[name][i];
  row={...original};
  $('fields').replaceChildren();
  for(const key of files[name].header){
    const label=document.createElement('label');
    label.textContent=labels[key]||key.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
    const value=fields[key]??original?.[key]??(key==='esfera'?'federal':'');
    const long=['trecho','contexto','descricao','impacto','objetivo','caminho','indicador','atividade','pergunta'].includes(key)||value.length>90;
    const field=document.createElement(options[key]?'select':long?'textarea':'input');
    if(options[key])setOptions(field,[['','Selecione'],...options[key].split(' ').map(v=>[v,v])],value);
    if(field.tagName==='TEXTAREA')field.rows=3;
    if(original && key==='id')field.readOnly=true;
    field.name=key;
    row[key]=field.value=value;
    field.oninput=()=>{row[key]=field.value;preview();};
    label.append(field);
    $('fields').append(label);
  }
  $('review').open=false;
  preview();
}
function preview(){
  saved=false;
  $('feedback').textContent='';
  $('private-status').textContent='';
  $('confirm-send').hidden=true;
  $('publication-consent').checked=false;
  $('send-editor').disabled=true;
  $('meta').textContent=[titles[name],row.etapa,row.partido,row.autor_id,row.id].filter(Boolean).join(' · ');
  $('title').textContent=row.titulo||row.nome||row.sigla||row.item_id||'Nova ficha';
  $('lead').textContent=row.objetivo||row.instrumento||row.atividade||row.descricao||row.rotulo||row.campo||'';
  $('quote').textContent=row.trecho||row.contexto||'';
  $('source').hidden=!/^https?:\/\//i.test(row.url||'');
  if(!$('source').hidden)$('source').href=row.url;
  const original=tables[name][index];
  const changed=files[name].header.filter(k=>row[k]!== (original?.[k]||''));
  dirty=Boolean(changed.length);
  $('changes').replaceChildren();
  for(const key of changed){
    const p=document.createElement('p');
    const del=document.createElement('del'),ins=document.createElement('ins');
    p.textContent=labels[key]||key;
    del.textContent=original?.[key]||'Vazio';
    ins.textContent=row[key]||'Vazio';
    p.append(del,ins);$('changes').append(p);
  }
  const state=$('validation');
  output='';
  try{
    if(dirty){
      const csv=files[name].change(index,row);
      const validated=validateEdit(tables,name,csv);
      if(files[name].header.some(k=>validated[index]?.[k]!==row[k].trim()))throw new Error('Confira as quebras de linha e colunas antes de enviar.');
      output=csv;
    }
    state.textContent=dirty?'Acervo válido · '+(changed.length===1?'1 campo alterado':changed.length+' campos alterados'):'Edite um campo para conferir a alteração.';
    state.dataset.error='false';
  }catch(e){state.textContent=e.message;state.dataset.error='true';}
  $('save-private').disabled=!dirty;
  $('prepare-send').disabled=!output;
  $('github').href='https://github.com/'+repoName+'/edit/main/dados/'+name+'.csv';
  $('github').hidden=$('copy').disabled=$('download').disabled=!output;
}
const discard=()=>!dirty||saved||confirm('Descartar as alterações desta ficha?');
$('file').onchange=()=>{
  if(!discard()){$('file').value=name;return;}
  name=$('file').value;selectFile(0);
};
$('record').onchange=()=>{if(discard())edit(Number($('record').value));else $('record').value=index;};
$('add').onclick=()=>{if(discard())edit(tables[name].length);};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(output);$('feedback').textContent='CSV copiado. Confira as diferenças antes de enviar.';}
  catch{$('feedback').textContent='A cópia foi bloqueada. Baixe o CSV.';}
};
$('download').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([output],{type:'text/csv;charset=utf-8'}));
  a.download=name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('beforeunload',e=>{if(dirty&&!saved){e.preventDefault();e.returnValue=true;}});
load().catch(e=>{$('loading').textContent=e.message;});

function proposal(){
  const original=tables[name][index];
  const fields=Object.fromEntries(files[name].header.filter(k=>row[k]!== (original?.[k]||'')).map(k=>[k,row[k]]));
  return {table:name,index,sha256:hashes[name],fields};
}
function restore(draft){
  if(hashes[draft.table]!==draft.sha256){
    $('private-status').textContent='O arquivo mudou desde que você começou. Confira os campos e reaplique as alterações na edição atual.';
    return false;
  }
  name=draft.table;
  $('file').value=name;
  selectFile(draft.index);
  edit(draft.index,draft.fields);
  return true;
}
async function enableAccount(){
  const box=$('editor-account');
  try{
    const {settings}=await get('../comunidade.json').then(r=>r.json());
    if(!settings.participation)return;
    box.hidden=false;
    account=await connection('../','editor');
    if(account.authenticated)privateState=await account.request('editor');
    account.render(box,leaving=>{
      if(busy)return false;
      if(leaving||account.authenticated){
        if(!discard())return false;
        saved=true;return true;
      }
      try{
        sessionStorage.setItem(returnKey,JSON.stringify(proposal()));
        saved=true;
        return true;
      }catch{
        if(!dirty)return true;
        $('feedback').textContent='O navegador bloqueou o rascunho. Baixe a ficha antes de entrar.';
        return false;
      }
    });
    const stored=sessionStorage.getItem(returnKey);
    if(stored){
      sessionStorage.removeItem(returnKey);
      const draft=JSON.parse(stored);
      if(!restore(draft)){
        const note=document.createElement('p'),details=document.createElement('pre');
        note.textContent='A base foi atualizada durante o login. Confira e reaplique os campos abaixo.';
        details.textContent=JSON.stringify(draft.fields,null,2);
        box.append(note,details);
      }
    }
    if(!privateState)return;
    $('editor-intake').hidden=false;
    $('manual-editor').open=false;
    listDrafts();
  }catch{
    box.hidden=false;
    box.textContent='Serviço de participação indisponível. Você ainda pode editar e baixar o CSV.';
  }
}

function listDrafts(){
  const root=$('my-drafts');
  const heading=document.createElement('h3');
  heading.textContent='Rascunhos privados ('+privateState.drafts.length+')';
  root.replaceChildren(heading);
  for(const draft of privateState.drafts){
    const original=tables[draft.table][draft.index];
    const el=document.createElement('div'),title=document.createElement('strong');
    const open=document.createElement('button'),remove=document.createElement('button');
    title.textContent=titles[draft.table]+' · '+(draft.fields.titulo||draft.fields.nome||original?.titulo||original?.nome||'Linha '+(draft.index+1));
    open.type=remove.type='button';
    open.textContent='Continuar';
    open.className=remove.className='button compact';
    open.onclick=()=>{
      if(!discard()||!restore(draft))return;
      saved=true;
      $('private-status').textContent='Rascunho recuperado da sua conta.';
      $('record').focus();
    };
    remove.textContent='Excluir';
    remove.onclick=()=>{if(confirm('Excluir este rascunho privado?'))updateAccount('delete',draft);};
    el.append(title,open,remove);
    if(draft.sha256!==hashes[draft.table]){
      const details=document.createElement('details'),label=document.createElement('summary'),pre=document.createElement('pre');
      label.textContent='A base mudou. Conferir campos salvos';
      pre.textContent=JSON.stringify(draft.fields,null,2);
      details.append(label,pre);
      open.disabled=true;
      el.append(details);
    }
    root.append(el);
  }
}

async function updateAccount(action,edit){
  if(busy||!privateState)return;
  const status=$('private-status');
  const existing=privateState.drafts.find(d=>d.table===edit.table&&d.index===edit.index&&d.sha256===edit.sha256);
  if(existing && action!=='delete' && JSON.stringify(edit.fields)!==JSON.stringify(existing.fields)
    &&!confirm('Há um rascunho diferente desta ficha em sua conta. Substituí-lo pela edição atual?'))return;
  busy=true;
  $('workspace').inert=true;
  status.textContent='Salvando…';
  try{
    privateState=await account.request('editor',{revision:privateState.revision,action,edit,
      consent:action==='submit'&&$('publication-consent').checked});
    if(action==='submit'){
      selectFile(Math.min(index,tables[name].length));
      status.textContent='Proposta recebida para curadoria. Ela só aparecerá no quadro após aprovação e publicação.';
    }else if(action==='save'){
      saved=true;
      $('save-private').disabled=true;
      status.textContent='Rascunho salvo na sua conta. Nenhum conteúdo foi publicado.';
    }else{
      if(edit.table===name&&edit.index===index)saved=false;
      $('save-private').disabled=!dirty;
      status.textContent='Rascunho excluído da conta.';
    }
    listDrafts();
  }catch(e){status.textContent=e.message;}
  finally{
    $('workspace').inert=false;
    busy=false;
  }
}
$('save-private').onclick=()=>updateAccount('save',proposal());
$('prepare-send').onclick=()=>{
  $('review').open=true;
  $('confirm-send').hidden=false;
  $('publication-consent').focus();
};
$('publication-consent').onchange=()=>{
  $('send-editor').disabled=!$('publication-consent').checked||!output;
};
$('send-editor').onclick=()=>{
  if(output&&$('publication-consent').checked)updateAccount('submit',proposal());
};
