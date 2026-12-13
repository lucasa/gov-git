import {check} from '../shared/community.mjs';
import {columns} from '../shared/schema.mjs';
import {prepareFile,validateEdit} from '../static/csv.mjs';

export const editorState=(ledger,key)=>ledger.editors?.[key]??{revision:0,drafts:[]};
const nameOf=edit=>edit.table+'.csv';
const currentHash=(source,edit)=>source.manifest.find(f=>f.file===nameOf(edit)).sha256;
const same=(a,b)=>a.table===b.table&&a.index===b.index&&a.sha256===b.sha256;

function shape(edit){
  const {table,index,sha256,fields}=edit;
  check(typeof table==='string'&&Object.hasOwn(columns,table)&&Number.isSafeInteger(index)&&index>=0);
  check(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256));
  check(fields&&typeof fields==='object'&&!Array.isArray(fields)&&Object.keys(fields).length>0);
  const keys=columns[table].split(' ');
  check(Object.entries(fields).every(([k,v])=>keys.includes(k)&&typeof v==='string'&&v.length<=16000));
  check(Buffer.byteLength(JSON.stringify(fields))<=48000,'Ficha muito grande.');
  return {table,index,sha256,fields};
}

// Never accept a path or a complete file from a browser. Start with the reviewed row.
function apply(source,edit,files=source.files,tables=source.tables){
  const {table,index,fields}=edit;
  const original=source.tables[table][index];
  const position=original?index:tables[table].length;
  const file=prepareFile(files[nameOf(edit)]);
  const row=Object.fromEntries(file.header.map(k=>[k,fields[k]??original?.[k]??'']));
  check(!original?.id||row.id===original.id,'Preserve o identificador.');
  check(file.header.some(k=>row[k].trim()!==(original?.[k]||'')),'Nenhuma mudança.');
  const csv=file.change(position,row);
  const parsed=validateEdit(tables,table,csv);
  check(file.header.every(k=>parsed[position]?.[k]===row[k].trim()));
  return {csv,parsed};
}

export function updateEditor(source,ledger,key,{revision,action,edit,consent}){
  const current=editorState(ledger,key);
  check(revision===current.revision,'Conflito de versão.');
  const change=shape(edit);
  const drafts=current.drafts.filter(d=>!same(d,change));
  let queue=ledger.queue;
  if(action==='delete'){
    check(drafts.length<current.drafts.length,'Rascunho indisponível.');
  }else{
    check(change.sha256===currentHash(source,change),'Conflito de versão.');
    const rows=source.tables[change.table];
    check(change.index<=rows.length);
    if(action==='save'){
      check(drafts.length<20,'Limite de rascunhos atingido.');
      drafts.unshift(change);
    }else{
      check(action==='submit'&&consent===true,'Confirme o envio público da proposta.');
      apply(source,change);
      queue=[...queue,{type:'edit',value:change}];
    }
  }
  return {...ledger,queue,editors:{...ledger.editors,[key]:{revision:revision+1,drafts}}};
}

// Prepare a review branch. A concurrent or stale edit must never replace a reviewed row.
export function stageEdits(source,records){
  const files={...source.files},tables={...source.tables},written=new Set();
  const changes=new Map(),conflicts=[];
  for(const record of records){
    if(record.type!=='edit')continue;
    const edit=shape(record.value);
    const {table,index}=edit,file=nameOf(edit);
    const row=table+'/'+index;
    if(edit.sha256!==currentHash(source,edit)||index>source.tables[table].length){
      conflicts.push({reason:'base alterada',edit});continue;
    }
    if(written.has(row)){conflicts.push({reason:'outra proposta para a mesma linha',edit});continue;}
    try{
      const {csv,parsed}=apply(source,edit,files,tables);
      files[file]=Buffer.from(csv);
      tables[table]=parsed;
      changes.set(file,csv);
      if(index<source.tables[table].length)written.add(row);
    }catch{
      conflicts.push({reason:'revisar campos ou vínculos entre arquivos',edit});
    }
  }
  return {changes,conflicts};
}
