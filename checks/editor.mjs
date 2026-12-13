import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCatalog} from '../scripts/catalog.mjs';
import {blankLedger,receive,exportBatch,integrate} from '../server/ledger.mjs';
import {emptySnapshot} from '../shared/community.mjs';
import {editorState,updateEditor,stageEdits} from '../server/editor.mjs';
import {parseTable} from '../shared/schema.mjs';

const source=await readCatalog();
const file='epicos.csv',table='epicos',index=0;
const sha256=source.manifest.find(f=>f.file===file).sha256;
const fields={titulo:'Revisão proposta, com "aspas" e acentos'};
const edit={table,index,sha256,fields};
const submit={action:'submit',edit,revision:0,consent:true};
const state=blankLedger();

test('Rascunho privado entre sessões não vai para o lote, para votos ou para outra conta',()=>{
  const saved=updateEditor(source,state,'account-a',{...submit,action:'save',consent:false});
  assert.deepEqual(editorState(saved,'account-a').drafts,[edit]);
  assert.deepEqual(editorState(saved,'account-b').drafts,[]);
  assert.deepEqual(exportBatch(saved,0),exportBatch(state,0));
  const voted=receive(source.catalog,{...emptySnapshot(),settings:{quorum:1,threshold:60}},saved,'account-a',{
    batch:{version:1,sequence:1,changes:[{type:'priority',item:source.catalog.items[0].id,value:true}]}});
  assert.deepEqual(editorState(voted,'account-a').drafts,[edit]);
  assert.throws(()=>updateEditor(source,saved,'account-a',submit),/Conflito/);
  assert.throws(()=>updateEditor(source,saved,'account-a',{...submit,revision:1,consent:false}),/Confirme/);
  const deleted=updateEditor(source,saved,'account-a',{...submit,revision:1,action:'delete'});
  assert.deepEqual(editorState(deleted,'account-a').drafts,[]);
  assert.deepEqual(exportBatch(deleted,0).records,[]);
});

test('A edição autorizada altera apenas a linha proposta no CSV do PR e preserva o cursor da curadoria',()=>{
  const submitted=updateEditor(source,state,'account-a',{...submit,edit:{...edit,email:'fake@example.org'}});
  const delta=exportBatch(submitted,0);
  assert(!JSON.stringify(delta).includes('account-a'));
  assert(!JSON.stringify(delta).includes('fake@example.org'));
  const {changes,conflicts}=stageEdits(source,delta.records);
  assert.equal(conflicts.length,0);
  assert.deepEqual([...changes.keys()],[file]);
  const rows=parseTable(table,Buffer.from(changes.get(file)));
  assert.equal(rows[0].titulo,fields.titulo);
  assert.deepEqual(rows.slice(1),source.tables[table].slice(1));
  const published=integrate(source.catalog,emptySnapshot(),delta);
  assert.equal(published.cursor,1);
  assert.equal(published.records.length,0);
  assert.deepEqual(exportBatch(submitted,1).records,[]);
});

test('Conflitos de linha e base alterada ficam separados. O editor não grava em outros caminhos.',()=>{
  const first={type:'edit',value:edit};
  const second={type:'edit',value:{...edit,fields:{titulo:'Outra alteração'}}};
  const stale={type:'edit',value:{...edit,sha256:'0'.repeat(64)}};
  const {changes,conflicts}=stageEdits(source,[first,second,stale]);
  assert.equal(conflicts.length,2);
  assert.equal(parseTable(table,Buffer.from(changes.get(file)))[0].titulo,fields.titulo);
  for(const invalid of [stale.value,{...edit,table:'../portal'},{...edit,index:-1},
    {...edit,fields:{id:'outro-id'}},{...edit,fields:{titulo:'=1+1'}},
    {...edit,fields:{outra_coluna:'abc'}},{...edit,fields:{autor_id:'autor-que-nao-existe'}}]){
    assert.throws(()=>updateEditor(source,state,'account-a',{...submit,edit:invalid}));
  }
});

test('Uma nova linha é validada no conjunto e pode entrar no mesmo lote que outra ficha',()=>{
  const newTheme={table:'temas',index:source.tables.temas.length,
    sha256:source.manifest.find(f=>f.file==='temas.csv').sha256,
    fields:{id:'tema-para-teste',titulo:'Teste',rotulo:'Teste',simbolo:'T'}};
  const next=updateEditor(source,state,'one',submit);
  const result=updateEditor(source,next,'two',{...submit,edit:newTheme});
  const {changes,conflicts}=stageEdits(source,exportBatch(result,0).records);
  assert.equal(conflicts.length,0);
  assert.equal(changes.size,2);
  assert.equal(parseTable('temas',Buffer.from(changes.get('temas.csv'))).at(-1).id,'tema-para-teste');
});
