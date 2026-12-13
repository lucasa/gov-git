import { categories } from './suggestion-model.js';

export async function request(path,body,signal) {
  const response = await fetch('./api/'+path,{
    method:body?'POST':'GET',signal,
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok || !result) throw new Error(result?.error || 'Não foi possível concluir. Tente de novo.');
  return result;
}

export function suggestionList(panel, {items,themes,escapeHtml:h,httpUrl,legacy=[]}, admin=false) {
  panel.innerHTML = `<div class="library-head"><h2>${admin?'Banco de sugestões':'Minhas sugestões'}</h2>
    <select aria-label="Filtrar sugestões por categoria"><option value="">Todas as categorias</option>
    ${Object.entries(categories).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></div>
    <p class="local-note">${admin?'Fila de triagem da administração.':'Suas sugestões ficam salvas no banco do Gov.git.'}</p>
    <div class="records"></div><p role="status"></p><button type="button" class="button compact" hidden>Ver mais</button>`;
  const filter=panel.querySelector('select');
  const records=panel.querySelector('.records');
  const status=panel.querySelector('[role=status]');
  const button=panel.querySelector('button');
  const legacyRows = legacy.map(old=>({...old, themes:old.themes || [old.episode],
    summary:[old.goal,old.impact,old.approach,old.indicator].filter(Boolean).join('\n')}));
  function entry(row,local=false) {
    const labels=row.themes.map(id=>themes.get(id)?.label).filter(Boolean);
    const parent=items.get(row.parent);
    const source=httpUrl(row.link);
    return `<article class="post record">
      <small>${local?'Antiga · só neste navegador':'#'+Number(row.id)+' · Em triagem · '+new Date(row.created).toLocaleDateString('pt-BR')} · ${h(categories[row.kind]||'Sugestão')}</small>
      <h3>${h(row.title)}</h3>
      <p>${h(row.summary)}</p>
      ${row.person?`<p>Interessado · ${h(row.person)}</p>`:''}
      <small>${h(labels.join(' · ') || 'Tema a definir')}${parent?' · '+h(parent.title):''}</small>
      ${source||row.actor||row.text?`<details><summary>Referência informada</summary><p>${h(row.actor)}\n${h(row.text)}</p>
        ${source?`<a href="${h(source)}" target="_blank" rel="noopener noreferrer">Abrir referência</a>`:''}</details>`:'<small>Sem referência</small>'}
    </article>`;
  }
  let before='';
  async function load() {
    filter.disabled=true;
    button.hidden=true;
    status.textContent='Buscando sugestões…';
    try {
      const params=new URLSearchParams({kind:filter.value,before});
      const result=await request('suggestions'+(admin?'/queue':'')+'?'+params);
      records.insertAdjacentHTML('beforeend',result.rows.map(row=>entry(row)).join(''));
      if (!result.more && !admin) records.insertAdjacentHTML('beforeend',legacyRows.filter(row=>!filter.value||row.kind===filter.value).map(row=>entry(row,true)).join(''));
      status.textContent=records.childElementCount?'':'Nenhuma sugestão nesta seleção.';
      button.hidden=!result.more;
      button.textContent='Ver mais';
      before=result.rows.at(-1)?.id || '';
    } catch(error) {
      status.textContent=error.message;
      button.textContent='Tentar novamente';
      button.hidden=false;
    } finally {filter.disabled=false;}
  }
  filter.onchange=()=>{before='';records.replaceChildren();load();};
  button.onclick=load;
  load();
}
