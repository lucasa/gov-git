import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {columns,readCatalog} from '../scripts/catalog.mjs';

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'gov-git-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const base={esfera:'federal',natureza:'proposicao',instrumento:'PL federal',titulo:'Exemplo',autor_id:'autor',temas:'tema',etapa:'proposto',
    tipo_fonte:'divulgadas',fonte:'Relatório',url:'https://example.org/',trecho:'Texto original'};
  const data={
    temas:[{id:'tema',titulo:'Água, "saúde";\ne educação',rotulo:'Saúde',simbolo:'○'}],
    autores:[{id:'autor',nome:'Associação',tipo:'organization'}],
    epicos:[{...base,id:'epico',objetivo:'Melhorar',impacto:'Acesso',caminho:'Plano',indicador:'Cobertura',
      pergunta:'Quem recebe?',onde_apurar:'Relatório',url_apuracao:base.url}],
    trabalhos:[{...base,id:'plano',pai_id:'epico',plano:'sim'},{...base,id:'politica',pai_id:'plano',plano:'nao'}],
    tarefas:[{...base,id:'tarefa',pai_id:'politica'}],
    registros:[{item_id:'tarefa',data:'2024-02-29',descricao:'Início',url:base.url}]
  };
  const quote=v=>'"'+(v??'').replaceAll('"','""')+'"';
  const save=async name=>{
    const header=columns[name].split(' ').reverse();
    const records=(data[name]??[]).map(row=>header.map(key=>quote(row[key])).join(';'));
    await writeFile(join(dir,name+'.csv'),'\uFEFF'+[header.join(';'),...records].join('\r\n')+'\r\n');
  };
  await Promise.all(Object.keys(columns).map(save));
  return {dir,data,save};
}

test('Planilha UTF-8 com BOM, colunas reordenadas, ponto e vírgula, aspas e quebra de linha',async t=>{
  const {dir,data,save}=await fixture(t);
  const {catalog,edition}=await readCatalog(dir);
  assert.equal(catalog.themes[0].title,data.temas[0].titulo);
  assert.equal(catalog.items.at(-1).parent,'politica');
  assert.equal((await readCatalog(dir)).edition,edition);
  data.epicos[0].titulo='Título corrigido';
  await save('epicos');
  assert.notEqual((await readCatalog(dir)).edition,edition);
});

test('Validação recusa a edição inteira e localiza o erro',async t=>{
  const {dir,data,save}=await fixture(t);
  for(const [name,field,value,pattern] of [
    ['epicos','esfera','municipal',/esfera inválido/],
    ['trabalhos','esfera','estadual',/esfera inválido/],
    ['tarefas','instrumento','',/obrigatório/],
    ['tarefas','id','epico',/Registro repetido/],
    ['tarefas','pai_id','inexistente',/Pai inexistente/],
    ['tarefas','pai_id','epico',/Tipo de pai/],
    ['trabalhos','pai_id','plano',/Ciclo/],
    ['epicos','temas','outro',/Tema desconhecido/],
    ['epicos','autor_id','desconhecido',/Autor desconhecido/],
    ['epicos','trecho','',/obrigatório/],
    ['epicos','partido','XX',/Partido desconhecido/],
    ['epicos','url','javascript:alert(1)',/HTTP/],
    ['epicos','titulo','=SOMA(A2)',/fórmula/],
    ['epicos','etapa','aprovado',/ato datado/],
    ['registros','data','2025-02-29',/Data inválida/],
  ]){
    const row=data[name][0],previous=row[field];
    row[field]=value;
    await save(name);
    await assert.rejects(readCatalog(dir),e=>e.message.startsWith(name+'.csv · linha 2')&&pattern.test(e.message));
    row[field]=previous;
    await save(name);
  }
  await writeFile(join(dir,'temas.csv'),'id,nome\n');
  await assert.rejects(readCatalog(dir),/temas.csv · cabeçalho inválido/);
});

test('Importação pelo Git lê o commit escolhido e ignora edições locais da origem',async t=>{
  const {execFileSync}=await import('node:child_process');
  const {mkdir,rename,readFile}=await import('node:fs/promises');
  const {dir}=await fixture(t);
  const run=(cwd,command,...args)=>execFileSync(command,args,{cwd,encoding:'utf8',stdio:'pipe'}).trim();
  function repo(cwd) {
    run(cwd,'git','init','--quiet');
    run(cwd,'git','add','.');
    run(cwd,'git','-c','user.name=Teste','-c','user.email=teste@example.org','commit','--quiet','-m','Acervo de teste');
  }
  const src=join(dir,'origem'),nested=join(src,'planilhas'),dest=join(dir,'destino');
  await mkdir(nested,{recursive:true});
  await mkdir(join(dest,'dados'),{recursive:true});
  for(const name of Object.keys(columns))await rename(join(dir,name+'.csv'),join(nested,name+'.csv'));
  repo(src);
  const commit=run(src,'git','rev-parse','HEAD');
  const original=await readCatalog(nested);
  await writeFile(join(nested,'temas.csv'),'tabela inválida');
  await writeFile(join(dest,'dados','temas.csv'),'rascunho inicial');
  repo(dest);
  const importer=join(process.cwd(),'scripts/import.mjs');
  const execute=(...args)=>run(dest,process.execPath,importer,nested,...args);
  assert.throws(()=>execute(),/cabeçalho inválido/);
  assert.equal(await readFile(join(dest,'dados','temas.csv'),'utf8'),'rascunho inicial');
  assert.ok(execute(commit).includes(commit));
  assert.equal((await readCatalog(join(dest,'dados'))).edition,original.edition);
  assert.throws(()=>execute('HEAD'),/alterações nos CSVs/);
});
