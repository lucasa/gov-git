import { categories, acceptsParent } from './suggestion-model.js';
import { flat, request } from './client.js';
import { suggestionList } from './suggestion-list.js';

const examples = [
  'Quero sugerir um novo épico sobre passe livre para estudantes.',
  'Podemos incluir o MTST como interessado no debate sobre moradia?',
  'Quero sugerir uma tarefa de organizar uma audiência sobre o REDATA.',
];

export async function startInterview(context, scope) {
  const {dialog, themes, items, escapeHtml:h, httpUrl} = context;
  const controller = new AbortController();
  const {signal} = controller;
  dialog.addEventListener('close',()=>controller.abort(),{once:true});
  const close='<button class="close" type="button" data-action="close" aria-label="Fechar">×</button>';
  const heading=(title,info)=>`<div class="dialog-heading"><div class="interview-title"><span class="interviewer" aria-hidden="true"></span>
    <div><h2 id="dialog-title">${title}</h2><span class="mode">${info}</span></div></div>${close}</div>`;
  dialog.innerHTML=heading('Sugerir pauta','Preparando a conversa…');
  if (!dialog.open) dialog.showModal();
  const turns=[];
  let mode='manual', unsent='', related, edited={};
  let draft={kind:scope?.kind||'epic',parent:scope?.parent.id||'',themes:scope?.parent.themes||[]};
  try {
    mode=(await request('interview',null,AbortSignal.any([signal,AbortSignal.timeout(4000)]))).mode;
  } catch { /* A edição manual continua disponível. */ }
  if (signal.aborted || !dialog.open) return;
  const ai=['local','external'].includes(mode);
  const privacy=mode==='external'?'Ao conversar, suas mensagens vão para um provedor externo de IA.':'A IA roda no servidor desta instalação.';
  const info=mode==='local'?'IA local':ai?'IA externa':'Preenchimento manual';

  function mine(receipt) {
    dialog.innerHTML=`<div class="dialog-heading"><h2 id="dialog-title">${receipt?(flat?'Rascunho salvo':'Sugestão enviada'):'Histórico'}</h2>${close}</div>
      ${receipt?`<p class="received" role="status">${flat?'Salvo neste navegador. <a href="#/participar">Revisar e enviar</a>':`Registro #${Number(receipt)} em triagem. A sugestão ainda não foi publicada.`}</p>`:''}
      <div class="suggestions"></div><button type="button" class="button" data-return>${receipt?'Nova sugestão':'Voltar'}</button>`;
    dialog.querySelector('a[href="#/participar"]')?.addEventListener('click',()=>dialog.close());
    suggestionList(dialog.querySelector('.suggestions'),context);
    dialog.querySelector('[data-return]').onclick=()=>{
      if (!receipt) return chat();
      controller.abort();
      startInterview(context);
    };
    dialog.scrollTop=0;
    dialog.querySelector('.close').focus();
  }

  function chat() {
    const preview={...draft,...edited};
    dialog.innerHTML=`<div class="conversation">${heading('Sugerir pauta',info+' · Gov.git')}
      ${scope?`<div class="chat-context">${categories[scope.kind]} · ${h(scope.parent.title)}</div>`:''}
      <div role="log" aria-label="Conversa com a IA" tabindex="0" class="chat-log">
        <div class="bubble">${ai?'O que você quer sugerir? Conte do seu jeito. Posso ajudar a organizar a ideia e encontrar uma pauta relacionada.':'A IA não está configurada. Escreva a ideia abaixo e escolha a categoria na revisão.'}</div>
        ${turns.map(m=>`<div class="bubble ${m.role}"><span class="sr-only">${m.role==='user'?'Você':'IA'} </span>${h(m.content)}</div>`).join('')}
        ${!turns.length && ai && !scope?`<div class="examples"><small>Comece com um exemplo</small>${examples.map((text,i)=>`<button type="button" data-example="${i}">${text}</button>`).join('')}</div>`:''}
      </div>
      ${turns.length?`<div class="draft-strip"><small>Rascunho · ${categories[preview.kind]}</small><strong>${h(preview.title || 'Título a definir')}</strong>
        ${related?`<a href="#/pauta/${related.id}" target="_blank" rel="noopener noreferrer">No acervo · ${h(related.title)}</a>`:''}</div>`:''}
      <form id="interview-form">
        <label class="sr-only" for="answer">Sua mensagem</label>
        <textarea id="answer" rows="2" maxlength="1500" placeholder="${turns.length?'Continue a conversa ou peça uma correção…':'Escreva sua ideia ou faça uma pergunta…'}" required>${h(unsent)}</textarea>
        <p role="status" class="interview-state"></p>
        <div class="dialog-actions">
          <button class="button ${turns.length||!ai?'primary':''}" type="button" data-review>${turns.length||!ai?'Revisar sugestão':'Preencher sem IA'}</button>
          ${ai?`<button class="button ${turns.length?'':'primary'}" type="submit">Enviar à IA →</button>`:''}
        </div>
      </form>
      <div class="chat-foot"><small>${ai?privacy+' ':''}Use só informações públicas. ${flat?'O rascunho fica neste navegador.':'A administração recebe a ficha que você confirmar.'}</small>
      <button class="jump-link" type="button" data-mine>Minhas sugestões</button></div>
    </div>`;
    const form=dialog.querySelector('form'), field=form.querySelector('textarea');
    const log=dialog.querySelector('.chat-log');
    const state=form.querySelector('[role=status]');
    if (turns.length) log.scrollTop=log.scrollHeight;
    dialog.scrollTop=0;
    if (turns.length) field.setAttribute('aria-describedby','latest-reply');
    if (turns.length) log.lastElementChild.id='latest-reply';
    field.focus({preventScroll:true});
    dialog.querySelectorAll('[data-example]').forEach(button=>button.onclick=()=>{
      field.value=examples[button.dataset.example];
      field.focus();
    });
    dialog.querySelector('[data-mine]').onclick=()=>{unsent=field.value;mine();};
    form.querySelector('[data-review]').onclick=()=>{
      unsent=field.value;
      review();
    };
    field.onkeydown=event=>{
      if (ai && event.key==='Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      const message=field.value.trim();
      if (!ai || field.disabled) return;
      if (!message) {state.textContent='Digite sua mensagem para continuar.';return;}
      const user={role:'user',content:message};
      const messages=[...turns,user];
      // A tela conserva o histórico inteiro. A requisição carrega o início e a parte recente.
      let recent=messages;
      while (recent.length>3 && (recent.length>31 || JSON.stringify(recent).length>9500)) recent=[recent[0],...recent.slice(3)];
      const controls=[...dialog.querySelectorAll('button:not(.close),textarea')];
      controls.forEach(el=>el.disabled=true);
      state.textContent='A IA está lendo sua mensagem…';
      try {
        const next=await request('interview',{messages:recent,kind:scope?.kind,parentId:scope?.parent.id},AbortSignal.any([signal,AbortSignal.timeout(30000)]));
        if (signal.aborted || !form.isConnected) return;
        turns.push(user,{role:'assistant',content:next.reply});
        unsent='';
        draft=next.draft;
        // Preserva as correções feitas à mão e evita um vínculo incompatível após trocar de categoria.
        const current={...draft,...edited};
        if (!acceptsParent(current.kind,items.get(current.parent))) {
          draft.parent='';
          delete edited.parent;
        }
        related=items.get(next.related);
        chat();
      } catch(error) {
        if (signal.aborted) return;
        controls.forEach(el=>el.disabled=false);
        state.textContent=(error.name==='TimeoutError'?'A IA demorou a responder.':error.message)+' Sua mensagem foi mantida.';
        field.focus();
      }
    };
  }

  function review() {
    const urls=[...turns.filter(m=>m.role==='user').map(m=>m.content),unsent]
      .flatMap(value=>value.match(/https?:\/\/[^\s<>"]+/gi) || []).map(value=>httpUrl(value.replace(/[.,;]+$/,''))).filter(Boolean);
    const data={...draft,link:urls.at(-1)||'',...edited};
    const notes=[data.summary,unsent.trim()].filter(Boolean).join('\n');
    const title=data.title || (notes.length<=160?notes:'');
    dialog.innerHTML=`<form id="suggestion-review">
      ${heading('Revisar sugestão',flat?'Rascunho local':'Rascunho · Banco de sugestões')}
      <p class="local-note">Confira a categoria e o texto. ${flat?'Você poderá revisar o envio em Participar.':'Só os campos desta ficha seguem para triagem.'}</p>
      <label>Categoria<select name="kind">${Object.entries(categories).map(([key,label])=>`<option value="${key}" ${key===data.kind?'selected':''}>${label}</option>`).join('')}</select></label>
      <div data-person><label>Pessoa, movimento ou instituição<input name="person" maxlength="160" value="${h(data.person)}"></label>
        <p class="local-note">Uma indicação não confirma apoio, compromisso ou responsabilidade.</p></div>
      <label>Título<input name="title" maxlength="160" required value="${h(title)}"></label>
      <label>Resumo da sugestão<textarea name="summary" rows="4" maxlength="2400" required>${h(notes)}</textarea></label>
      <div data-link><label>Vincular a<select name="parent"></select></label></div>
      <details class="topic-choices"><summary>Temas · <span></span></summary>
        <div class="theme-options">${[...themes.values()].map(theme=>`<label><input type="checkbox" name="theme" value="${theme.id}" ${data.themes.includes(theme.id)?'checked':''}>${h(theme.label)}</label>`).join('')}</div>
      </details>
      <details class="source-fields" ${data.link||data.actor||data.text||data.kind==='material'?'open':''}><summary>Referência pública, se houver</summary>
        <label>Quem divulgou<input name="actor" maxlength="160" value="${h(data.actor)}"></label>
        <label>Link da publicação<input name="link" type="url" maxlength="2048" placeholder="https://" value="${h(data.link)}"></label>
        <label>Trecho e localização na fonte<textarea rows="2" name="text" maxlength="1600">${h(data.text)}</textarea></label>
      </details>
      <p class="form-error" role="alert"></p>
      <div class="dialog-actions"><button type="button" class="button" data-back>Voltar</button>
        <button class="button primary" type="submit">${flat?'Salvar rascunho':'Enviar sugestão'}</button></div>
    </form>`;
    const form=dialog.querySelector('form'), fields=form.elements;
    const boxes=[...form.querySelectorAll('[name=theme]')];
    const topics=()=>boxes.filter(box=>box.checked).map(box=>box.value);
    function updateTopics() {
      form.querySelector('.topic-choices span').textContent=topics().map(id=>themes.get(id).label).join(', ')||'A definir';
    }
    function setCategory(parent) {
      const kind=fields.kind.value;
      form.querySelector('[data-person]').hidden=kind!=='stakeholder';
      fields.person.required=kind==='stakeholder';
      form.querySelector('[data-link]').hidden=kind==='epic';
      fields.parent.innerHTML='<option value="">A definir na triagem</option>'+[...items.values()].filter(item=>acceptsParent(kind,item)).map(item=>
        `<option value="${item.id}" ${parent===item.id?'selected':''}>${h(item.title)}</option>`).join('');
      if (kind==='material') form.querySelector('.source-fields').open=true;
    }
    fields.kind.onchange=()=>setCategory(fields.parent.value);
    fields.parent.onchange=()=>{
      const parent=items.get(fields.parent.value);
      if (parent) for (const box of boxes) box.checked=parent.themes.includes(box.value);
      updateTopics();
    };
    boxes.forEach(box=>box.onchange=updateTopics);
    setCategory(data.parent);
    updateTopics();
    dialog.scrollTop=0;
    fields.kind.focus({preventScroll:true});
    const collect=()=>{
      const {theme,...values}=Object.fromEntries(new FormData(form));
      return {...values,themes:topics(),person:values.kind==='stakeholder'?values.person:''};
    };
    form.querySelector('[data-back]').onclick=()=>{
      const values=collect();
      const changes={actor:values.actor,text:values.text};
      if (values.link!==data.link || Object.hasOwn(edited,'link')) changes.link=values.link;
      for (const key of ['kind','title','summary','themes','parent','person']) {
        const original=key==='summary'?notes:key==='title'?title:data[key];
        if (JSON.stringify(values[key])!==JSON.stringify(original) || Object.hasOwn(edited,key)) changes[key]=values[key];
      }
      edited=changes;
      if (edited.summary!==undefined) unsent='';
      chat();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if (form.querySelector('[type=submit]').disabled) return;
      const record=collect();
      const error=form.querySelector('[role=alert]');
      if (record.summary.length>2400) {error.textContent='Reduza o resumo para até 2.400 caracteres.';return;}
      const parent=items.get(record.parent);
      if (parent && record.themes.length && !record.themes.some(id=>parent.themes.includes(id))) {
        error.textContent='Selecione um tema do item vinculado ou altere o vínculo.';
        form.querySelector('.topic-choices').open=true;
        return;
      }
      const buttons=[...form.querySelectorAll('button:not(.close)')];
      buttons.forEach(b=>b.disabled=true);
      try {
        const result=await request('suggestions',record,signal);
        if (!signal.aborted && form.isConnected) mine(result.id);
      } catch(failure) {
        error.textContent=failure.message;
        buttons.forEach(b=>b.disabled=false);
      }
    };
  }
  chat();
}
