export const roles = {
  execucao:'Execução', regulacao:'Regulação', participacao:'Participação social',
  deliberacao:'Deliberação', controle:'Fiscalização', financiamento:'Financiamento',
  pesquisa:'Pesquisa e dados', publico:'Público envolvido', autoria:'Autoria ou ato',
};
export const nature = {
  plano:'Programa presidencial', proposicao:'Proposição no Congresso', norma:'Base legal',
  obrigacao:'Previsão legal', controle:'Fiscalização federal', ato:'Ato documentado',
  programa:'Iniciativa federal', parceria:'Parceria com a União',
};

export function describe(item) {
  if (item.nature==='obrigacao') return 'Execução a apurar';
  if (item.nature==='norma') return 'Previsto em lei';
  if (item.evidenceType==='reportadas') return 'Relato do proponente';
  if (item.nature==='ato' && item.stage!=='aprovado') return 'Ato registrado';
  return {backlog:'Em triagem',proposto:'Proposta',tramitando:'Em tramitação',aprovado:'Aprovado',cancelado:'Cancelado',rejeitado:'Rejeitado'}[item.stage];
}

export function groupParticipants(catalog) {
  const items=new Map(catalog.items.map(i=>[i.id,i]));
  const grouped=new Map();
  for(const person of catalog.stakeholders) {
    const record=items.get(person.item);
    if(!record)continue;
    for(let item=record;item;item=items.get(item.parent)){
      if(!grouped.has(item.id))grouped.set(item.id,[]);
      grouped.get(item.id).push({...person,record});
    }
  }
  // Keep a policy tied to its own named proponents, even if its epic also has
  // institutions attached to a different initiative.
  for(const item of items.values()) {
    if(item.kind==='epic'||grouped.has(item.id))continue;
    const local=new Map();
    const records=[item,...catalog.items.filter(child=>child.parent===item.id && child.kind==='task')];
    for(const record of records){
      if(record.actor==='Legislação federal'||local.has(record.actor))continue;
      const role=record.nature==='plano'?'Proposta do programa presidencial.':
        record.nature==='proposicao'?'Autoria da proposição registrada.':'Instituição ou autoria indicada no documento.';
      local.set(record.actor,{name:record.actor,role,dimension:'autoria',record,ref:record.source.label,
        url:record.source.url,quote:record.source.quote});
    }
    if(local.size)grouped.set(item.id,[...local.values()]);
  }
  return grouped;
}

export function participantPanel(people,h) {
  return `<section class="people-panel">
    <h2>Quem participa</h2>
    <p>Os vínculos incluem os desdobramentos desta pauta. Ser citado ou convidado não significa apoiar a medida.</p>
    <div class="people-list">${people.map(p=>`<article class="person">
      <span class="eyebrow"><i></i>${roles[p.dimension]}</span>
      <h3>${h(p.name)}</h3><p>${h(p.role)}</p>
      <a href="#/pauta/${p.record.id}">${h(p.record.title)}</a>
      <details><summary>Conferir vínculo</summary>
        <blockquote>${h(p.quote)}</blockquote>
        <a href="${h(p.url)}" target="_blank" rel="noopener noreferrer">${h(p.ref)} ↗</a>
      </details>
    </article>`).join('')}</div></section>`;
}
