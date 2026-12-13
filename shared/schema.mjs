import { parse } from 'csv-parse/sync';

const fields = 'esfera natureza instrumento titulo autor_id partido temas etapa tipo_fonte fonte url trecho contexto';
export const columns = {
  temas: 'id titulo rotulo simbolo',
  epicos: 'id ordem '+fields+' tema_capa objetivo impacto caminho indicador pergunta onde_apurar url_apuracao',
  trabalhos: 'id ordem pai_id plano '+fields,
  tarefas: 'id ordem pai_id '+fields,
  autores: 'id nome tipo sigla retratos',
  partidos: 'sigla campo',
  registros: 'item_id data descricao url proxima_verificacao',
  evidencias: 'epico_id data situacao titulo ator escopo trecho url referencia proxima_verificacao url_original',
  interessados: 'nome area atividade papel url referencia item_id dimensao trecho',
  materiais: 'destino destino_id formato titulo url posicao url_referencia',
};
const issue = (row,msg) => { throw new Error(row.location+' · '+msg); };
const optional = (key,value) => value ? {[key]:value} : {};
const list = value => value ? value.split('|').map(s=>s.trim()) : [];

export function parseTable(name,bytes) {
  const filename = name+'.csv';
  let rows, content;
  try {
    content = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    const delimiter = content.split(/[\r\n]/,1)[0].includes(';') ? ';' : ',';
    rows = parse(content, {delimiter,skip_empty_lines:true,info:true,relax_column_count:true});
  } catch(e) {
    throw new Error(filename+' · linha '+(e.lines || 1)+' · CSV inválido ou fora de UTF-8. '+e.message);
  }
  const header = rows.shift()?.record.map(s=>s.trim()) ?? [];
  const expected = columns[name].split(' ');
  if(header.length!==expected.length || expected.some(k=>!header.includes(k))) {
    throw new Error(filename+' · cabeçalho inválido. Colunas esperadas: '+expected.join(','));
  }
  return rows.map(({record,info})=>{
    const row = {location:filename+' · linha '+info.lines};
    if(record.length!==header.length) issue(row,'Número de colunas diferente do cabeçalho.');
    header.forEach((field,n)=>{
      const value=record[n].trim();
      if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value) || /^[=+@-]/u.test(value))
        issue(row,field+' contém controle ou início de fórmula de planilha.');
      if(value && (field==='url'||field.startsWith('url_'))){
        let u;
        try { u = new URL(value); } catch {}
        if(!u || !/^https?:\/\//i.test(value) || u.username || u.password ||
           /[\s<>"`]/.test(value) || value.length>2048) issue(row,field+' deve ser um link HTTP ou HTTPS sem credenciais.');
      }
      row[field]=value;
    });
    return row;
  });
}

function required(row,names) {
  for(const key of names.split(' ')) if(!row[key]) issue(row,'Campo obrigatório vazio: '+key);
}
function oneOf(row,key,values) {
  if(!values.split(' ').includes(row[key]))issue(row,key+' inválido. Opções: '+values);
}
function unique(map,id,row,value) {
  if(map.has(id))issue(row,'Registro repetido: '+id);
  map.set(id,value);
}
function checkId(row) {
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.id) || row.id.length>160 || Object.hasOwn(Object.prototype,row.id))issue(row,'ID inválido: '+row.id);
}
function date(row){
  const instant=Date.parse(row.data+'T00:00:00Z');
  if(!Number.isFinite(instant) || new Date(instant).toISOString().slice(0,10)!==row.data)
    issue(row,'Data inválida. Use AAAA-MM-DD.');
  return row.data;
}

export function assemble(tables) {
  const themes = new Map(), parties=new Map(), authors=new Map(), actors=new Map();
  const nodes=new Map(), origins=new Map(), links=new Map();
  for(const row of tables.temas){
    required(row,'id titulo rotulo simbolo');
    checkId(row);
    if(row.id.startsWith('epico-') || ['settings','vote','suggest'].includes(row.id))issue(row,'ID reservado para a biblioteca.');
    unique(themes,row.id,row,{id:row.id,title:row.titulo,label:row.rotulo,symbol:row.simbolo});
  }
  for(const row of tables.autores){
    required(row,'id nome tipo');
    checkId(row);
    oneOf(row,'tipo','program mandate leadership movement organization union government collaboration');
    const portraits=list(row.retratos);
    if(portraits.some(id=>!/^([a-z0-9]+-)*[a-z0-9]+$/.test(id)))issue(row,'Retrato inválido.');
    unique(authors,row.id,row,row.nome);
    unique(actors,row.nome,row,{type:row.tipo,portraits,...optional('short',row.sigla)});
  }
  for(const row of tables.partidos){
    required(row,'sigla');
    if(row.campo)oneOf(row,'campo','esquerda direita');
    unique(parties,row.sigla,row,row.campo);
  }
  if(!tables.epicos.length) throw new Error('epicos.csv · É necessário pelo menos um épico.');
  for(const [table,kind] of [['epicos','epic'],['trabalhos','work'],['tarefas','task']]){
    for(const row of tables[table]){
      required(row,'id titulo autor_id temas etapa tipo_fonte fonte url trecho');
      checkId(row);
      required(row,'esfera natureza instrumento');
      oneOf(row,'esfera','federal');
      oneOf(row,'natureza','plano proposicao norma obrigacao controle ato programa parceria');
      oneOf(row,'etapa','backlog proposto tramitando cancelado rejeitado aprovado');
      oneOf(row,'tipo_fonte','protocoladas divulgadas reportadas');
      if(row.ordem && (!/^\d+$/.test(row.ordem)||!Number.isSafeInteger(Number(row.ordem))))issue(row,'Ordem inválida.');
      if(!authors.has(row.autor_id)) issue(row,'Autor desconhecido: '+row.autor_id);
      if(row.partido&&!parties.has(row.partido)) issue(row,'Partido desconhecido: '+row.partido);
      const ids=list(row.temas);
      if(new Set(ids).size!==ids.length)issue(row,'Tema repetido no mesmo registro.');
      for(const id of ids) if(!themes.has(id)) issue(row,'Tema desconhecido: '+id);
      const item={id:row.id,kind,scope:row.esfera,nature:row.natureza,instrument:row.instrumento,title:row.titulo,actor:authors.get(row.autor_id),...optional('party',row.partido),
        themes:ids,stage:row.etapa,evidenceType:row.tipo_fonte,source:{label:row.fonte,url:row.url,quote:row.trecho},
        ...optional('context',row.contexto)};
      if(kind==='epic'){
        required(row,'objetivo impacto caminho indicador pergunta onde_apurar url_apuracao');
        if(row.tema_capa&&!ids.includes(row.tema_capa))issue(row,'O tema de capa precisa constar na lista de temas.');
        if(row.tema_capa)item.coverTheme=row.tema_capa;
        item.goal=row.objetivo;
        item.guide={impact:row.impacto,approach:row.caminho,indicator:row.indicador};
        item.investigation={question:row.pergunta,where:row.onde_apurar,url:row.url_apuracao};
      } else {
        required(row,'pai_id');
        item.parent=row.pai_id;
        if(kind==='work'){
          oneOf(row,'plano','sim nao');
          if(row.plano==='sim')item.plan=true;
        }
      }
      unique(nodes,row.id,row,item);
      origins.set(row.id,row);
    }
  }
  for(const item of nodes.values()){
    if(!item.parent)continue;
    const row=origins.get(item.id),parent=nodes.get(item.parent);
    if(!parent)issue(row,'Pai inexistente: '+item.parent);
    if(item.kind==='task'?parent.kind!=='work':(parent.kind!=='epic' && !parent.plan))
      issue(row,'Tipo de pai incompatível: '+item.parent);
    if(!item.themes.some(id=>parent.themes.includes(id)))issue(row,'O item precisa compartilhar um tema com o pai.');
    const seen=new Set([item.id]);
    for(let p=parent;p;p=nodes.get(p.parent)){
      if(seen.has(p.id))issue(row,'Ciclo na hierarquia: '+p.id);
      seen.add(p.id);
    }
  }
  for(const r of tables.registros){
    required(r,'item_id data descricao url');
    const item=nodes.get(r.item_id);
    if(!item)issue(r,'Item inexistente: '+r.item_id);
    if(item.stageRecord)issue(r,'Registro de etapa repetido: '+item.id);
    item.stageRecord={date:date(r),text:r.descricao,url:r.url,...optional('follow',r.proxima_verificacao)};
  }
  for(const item of nodes.values()){
    if(['aprovado','rejeitado','cancelado'].includes(item.stage)&&!item.stageRecord)
      issue(origins.get(item.id),'Falta o ato datado em registros.csv para a decisão de '+item.id);
  }
  for(const r of tables.evidencias){
    required(r,'epico_id data situacao titulo ator escopo trecho url referencia proxima_verificacao');
    const item=nodes.get(r.epico_id);
    if(item?.kind!=='epic')issue(r,'Épico inválido: '+r.epico_id);
    (item.relatedEvidence??=[]).push({title:r.titulo,actor:r.ator,date:date(r).split('-').reverse().join('/'),
      state:r.situacao,scope:r.escopo,quote:r.trecho,url:r.url,ref:r.referencia,follow:r.proxima_verificacao,
      ...optional('reference',r.url_original)});
  }
  const stakeholders=tables.interessados.map(r=>{
    required(r,'nome area atividade papel dimensao url referencia');
    oneOf(r,'dimensao','participacao execucao controle publico deliberacao regulacao financiamento pesquisa');
    if(r.item_id)required(r,'trecho');
    if(r.item_id&&!nodes.has(r.item_id))issue(r,'Item inexistente: '+r.item_id);
    if(Boolean(r.url)!==Boolean(r.referencia))issue(r,'Preencha URL e referência juntas.');
    return {name:r.nome,area:r.area,dimension:r.dimensao,quote:r.trecho,activity:r.atividade,role:r.papel,url:r.url||null,ref:r.referencia||null,item:r.item_id||null};
  });
  const themeMaterials=[],epicMaterials=[];
  for(const r of tables.materiais){
    required(r,'destino destino_id formato titulo url');
    oneOf(r,'destino','tema epico');
    oneOf(r,'formato','Leitura Vídeo');
    const id=r.destino_id,material={format:r.formato,title:r.titulo,url:r.url};
    unique(links,[r.destino,id,r.url].join('|'),r,true);
    if(r.destino==='epico'){
      if(nodes.get(id)?.kind!=='epic')issue(r,'Épico inexistente: '+id);
      required(r,'posicao url_referencia');
      oneOf(r,'posicao','tese antitese sintese contexto');
      epicMaterials.push({epic:id,...material,stance:r.posicao,reference:r.url_referencia});
    } else {
      if(!themes.has(id))issue(r,'Tema inexistente: '+id);
      if(r.posicao||r.url_referencia)issue(r,'Posição e referência se aplicam aos materiais de épicos.');
      themeMaterials.push({theme:id,...material});
    }
  }
  const order=item=>Number(origins.get(item.id).ordem||Number.MAX_SAFE_INTEGER);
  const items=[...nodes.values()].sort((a,b)=>order(a)-order(b));
  return {schemaVersion:3,items,actors:Object.fromEntries(actors),themes:[...themes.values()],
    partySides:Object.fromEntries([...parties].filter(([,side])=>side)),themeMaterials,stakeholders,epicMaterials};
}
