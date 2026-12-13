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
const tables={},files={};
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
    tables[key]=parseTable(key,bytes);
    files[key]=prepareFile(bytes);
  }));
  assemble(tables);
  name=Object.hasOwn(columns,query.get('file'))?query.get('file'):'epicos';
  setOptions($('file'),Object.entries(titles),name);
  selectFile(Math.max(0,tables[name].findIndex(r=>r.id===query.get('id'))));
  $('workspace').hidden=false;
  $('loading').hidden=true;
}
function selectFile(i){
  const entries=tables[name].map((r,n)=>[n,(n+1)+' · '+(r.titulo||r.nome||r.sigla||r.descricao||r.id)]);
  entries.push([entries.length,'Nova linha']);
  setOptions($('record'),entries,i);
  edit(i);
}
function edit(i){
  index=i;
  $('record').value=String(index);
  const original=tables[name][i];
  row={...original};
  $('fields').replaceChildren();
  for(const key of files[name].header){
    const label=document.createElement('label');
    label.textContent=labels[key]||key.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
    const value=original?.[key]??(key==='esfera'?'federal':'');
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
  $('feedback').textContent='';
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
    state.textContent=dirty?'✓ Acervo válido · '+changed.length+' campo(s) alterado(s)':'Edite um campo para conferir a alteração.';
    state.dataset.error='false';
  }catch(e){state.textContent=e.message;state.dataset.error='true';}
  $('github').href='https://github.com/'+repoName+'/edit/main/dados/'+name+'.csv';
  $('github').hidden=$('copy').disabled=$('download').disabled=!output;
}
const discard=()=>!dirty||confirm('Descartar as alterações desta ficha?');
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
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true;}});
load().catch(e=>{$('loading').textContent=e.message;});
