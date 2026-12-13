import { carouselArt, startCarousel, portrait } from './mascots.js';
import { roles, nature, describe, groupParticipants, participantPanel } from './people.js';
import { showcase } from './showcase.js';
import { dataPage } from './data.js';
import { donationsPage } from './donations.js';
import { flat, request, emailAction } from './client.js';
import { suggestionList } from './suggestion-list.js';
import { startInterview } from './interview.js';

const content = document.querySelector('main');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const stages = [
  ['backlog', 'Backlog'], ['proposto', 'Proposto'], ['tramitando', 'Tramitando'],
  ['cancelado', 'Cancelado'], ['rejeitado', 'Rejeitado'], ['aprovado', 'Aprovado'],
].map(([id, label]) => ({ id, label }));
const kinds = { epic: 'Épico', work: 'Trabalho', task: 'Tarefa' };
const boardTypes = {
  epic: { title: 'Quadro de épicos', search: 'Buscar épicos' },
  work: { title: 'Quadro de trabalhos e políticas', search: 'Buscar trabalhos e políticas', suggest: 'Sugerir trabalho ou política' },
  policies: { title: 'Políticas do plano', search: 'Buscar políticas do plano', suggest: 'Sugerir política do plano' },
  task: { title: 'Quadro de tarefas', search: 'Buscar tarefas', suggest: 'Sugerir tarefa' },
};
const actorTypes = new Map([
  ['program', 'Programa eleitoral'],
  ['mandate', 'Mandato parlamentar'],
  ['leadership', 'Liderança parlamentar'],
  ['movement', 'Movimento social'],
  ['organization', 'Organização da sociedade civil'],
  ['union', 'Sindicato'],
  ['government', 'Instituição pública'],
  ['collaboration', 'Colaboração institucional'],
]);

const boardFilters = new Map();
const expandedThemes = new Set();
let grouping = 'themes';
const formTitles = {
  evidence: 'Indicar evidência', subscribe: 'Acompanhar por e-mail', adjust: 'Precisa de ajustes',
  basis: 'Sugerir fundamento', comment: 'Comentar na Thread', invite: 'Sugerir convite',
};
const initial = await fetch('./acervo.json')
  .then(response => {
    if (!response.ok) throw new Error('Acervo indisponível');
    return response.json();
  })
  .catch(() => null);

const themes = new Map(initial?.themes.map(theme => [theme.id, theme]));
const items = new Map(initial?.items.map(item => [item.id, item]));
const actors = new Map(Object.entries(initial?.actors ?? {}));
const participants=initial ? groupParticipants(initial) : new Map();
const childrenByParent = new Map();
for (const item of items.values()) {
  if (!item.parent) continue;
  if (!childrenByParent.has(item.parent)) childrenByParent.set(item.parent, []);
  childrenByParent.get(item.parent).push(item);
}
if(flat && initial)await flat.init(initial);
const mailEnabled = (await request('email/status').catch(()=>({}))).enabled===true;
const epics = [...items.values()]
  .filter(item => item.kind === 'epic')
  .sort((a, b) => (a.goal || a.title).localeCompare(b.goal || b.title, 'pt-BR'));
const searchIndex = new Map();
const descendants = new Map();
for (const item of items.values()) {
  searchIndex.set(item.id, searchKey([
    item.title, item.goal, item.instrument, item.actor, ...(participants.get(item.id)??[]).map(p=>p.name), actors.get(item.actor)?.short, item.party, item.source.label,
    ...item.themes.flatMap(id => [themes.get(id).title, themes.get(id).label]),
  ].filter(Boolean).join(' ')));
  const epic = ancestorsOf(item)[0];
  if (epic) {
    if (!descendants.has(epic.id)) descendants.set(epic.id, []);
    descendants.get(epic.id).push(item);
  }
}
const session = await request('session').catch(()=>({signedIn:false,admin:false}));
const adminLink=document.querySelector('.admin-link');
const canParticipate=Boolean(flat)||session.signedIn;
if(flat){
  adminLink.classList.remove('admin-link');
  adminLink.dataset.nav='participar';
  adminLink.textContent=flat.loginRequired()?'Entrar':'Participar';
  adminLink.title=flat.loginRequired()?'Entrar e participar':'Minhas contribuições';
  adminLink.setAttribute('aria-label',adminLink.title);
  adminLink.href='#/participar';
  adminLink.hidden=false;
}else if(session.admin) adminLink.hidden=false;
else if(session.signedIn) adminLink.remove();
else {
  adminLink.classList.remove('admin-link');
  adminLink.removeAttribute('data-nav');
  adminLink.textContent='Entrar';
  adminLink.title='Entrar com ChatGPT';
  adminLink.setAttribute('aria-label',adminLink.title);
  adminLink.href='/signin-with-chatgpt';
  adminLink.target='_top';
  adminLink.hidden=false;
}
const participation = canParticipate ? await request('participation').catch(()=>null) : null;
function signIn() {
  dialog.innerHTML=`<div class="dialog-heading"><h2 id="dialog-title">Participe do Gov.git</h2>
    <button type="button" class="close" aria-label="Fechar" data-action="close">×</button></div>
    <p>O quadro é aberto. Entre com sua conta do ChatGPT para votar, comentar e enviar sugestões.</p>
    <a class="button primary" target="_top" href="/signin-with-chatgpt">Entrar com ChatGPT</a>`;
  if(!dialog.open)dialog.showModal();
}
let noticeTimer;
let activeForm;
let activeItem;


function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function httpUrl(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    // Only absolute web URLs are accepted.
  }
  return '';
}

function itemPath(item) {
  return `#/pauta/${item.id}`;
}

function ancestorsOf(item) {
  const ancestors = [];
  for (let parent = items.get(item.parent); parent; parent = items.get(parent.parent)) {
    ancestors.unshift(parent);
  }
  return ancestors;
}

function boardItems(parentId, type) {
  const kind = type === 'policies' ? 'work' : type;
  return parentId ? (childrenByParent.get(parentId) ?? []).filter(item => item.kind === kind) : epics;
}

function actions(item) {
  return participation?.items[item.id] ?? { priority: false, adjustment: null, posts: [] };
}

function showNotice(message) {
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3500);
}

const icons = {
  external: '<path d="M5 19 19 5M6 5h13v13"/>',
  right: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  themes: '<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
  stages: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18m6-18v18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.1"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
}

function status(item) {
  const stage = stages.find(stage => stage.id === item.stage);
  return `<span class="status ${stage.id}"><i></i>${item.nature==='obrigacao'||item.nature==='norma'||item.nature==='ato'||item.evidenceType==='reportadas' ? describe(item) : stage.label}</span>`;
}

function author(item, compact = false) {
  const actor = actors.get(item.actor);
  const name = escapeHtml(compact && actor?.short ? actor.short : item.actor);
  if (!actor) return `<p class="card-author">${name}</p>`;
  const portraits = actor.portraits.map(id => `<span class="author-avatar avatar-${escapeHtml(id)}"></span>`).join('');
  const party = item.party ? `<span class="author-party"> · ${escapeHtml(item.party)}</span>` : '';
  return `<div class="card-author" title="${escapeHtml(item.actor)}">
    ${portraits ? `<span class="author-avatars" aria-hidden="true">${portraits}</span>` : ''}
    <div><span class="author-name">${name}${compact ? party : ''}</span>${compact ? '' : `<span class="author-type">${actorTypes.get(actor.type) ?? ''}</span>`}</div>
  </div>`;
}

function themeLabels(item) {
  return item.themes.map(id => `<a class="topic" data-theme="${id}" href="#/temas/${id}">${escapeHtml(themes.get(id).label)}</a>`).join('');
}

function matchingLinks(item) {
  if (!item.hits?.length) return '';
  return `<div class="matching-links">${item.hits.map(hit => `
    <a href="${itemPath(hit)}">
      <span>${hit.plan ? 'Plano' : kinds[hit.kind]} · ${status(hit)}</span>
      ${escapeHtml(hit.title)} ${icon('right')}
    </a>`).join('')}</div>`;
}

function card(item) {
  const side = initial.partySides[item.party];
  const partyLabel = [item.party, side].filter(Boolean).join(' · ');
  const workCount = boardItems(item.id, 'work').length;
  const taskCount = boardItems(item.id, 'task').length;
  const childLabels = [
    workCount ? `${workCount} ${item.plan ? (workCount === 1 ? 'política' : 'políticas') : (workCount === 1 ? 'trabalho' : 'trabalhos')}` : '',
    taskCount ? `${taskCount} ${taskCount === 1 ? 'tarefa' : 'tarefas'}` : '',
  ].filter(Boolean);
  return `<article class="card ${side ?? ''}">
    <div class="card-topic">${themeLabels(item)}${item.kind === 'epic' ? status(item) : ''}</div>
    <h3><a href="${itemPath(item)}">${escapeHtml(item.title)}</a></h3>
    ${item.kind!=='epic' ? `<p class="card-children">${nature[item.nature]} · ${escapeHtml(describe(item))}</p>`:''}
    ${item.goal ? `<p class="card-goal">${escapeHtml(item.goal)}</p>` : ''}
    ${author(item)}
    ${partyLabel ? `<span class="party-label">${escapeHtml(partyLabel)}</span>` : ''}
    ${childLabels.length ? `<p class="card-children">${childLabels.join(' · ')}</p>` : ''}
    ${item.stageRecord ? `<p class="card-stage-record">${escapeHtml(item.stageRecord.text)}</p>` : ''}
    ${matchingLinks(item)}
    <div class="card-bottom">
      <a class="source-mini" href="${escapeHtml(httpUrl(item.source.url))}" target="_blank" rel="noopener noreferrer">Fonte pública ${icon('external')}</a>
      <a class="card-open" href="${itemPath(item)}" aria-label="Abrir ${escapeHtml(item.title)}">${icon('right')}</a>
    </div>
  </article>`;
}

function searchField(label, value, main = false) {
  return `<label class="search">${icon('search')}
    <input id="search" type="search" aria-label="${label}" placeholder="${label}" value="${escapeHtml(value)}"${main ? ' aria-keyshortcuts="/" enterkeyhint="search"' : ''}>
    ${main ? '<kbd aria-hidden="true">/</kbd>' : ''}
  </label>`;
}

function home() {
  return `<section class="hero" aria-labelledby="board-title">
    ${carouselArt()}
    <div class="shell hero-copy">
      <p class="eyebrow"><svg aria-hidden="true" viewBox="0 0 28 20"><rect width="28" height="20" rx="3" fill="#248151"/><path fill="#ffcd3c" d="M2.5 10 14 2.5 25.5 10 14 17.5Z"/><circle cx="14" cy="10" r="4.4" fill="#21588b"/><path d="M10 9q4 0 8 3" stroke="white" fill="none"/></svg> Plataforma cívica independente</p>
      <h1 id="board-title">Para onde vai o <span>Brasil?<svg aria-hidden="true" viewBox="0 0 220 22" preserveAspectRatio="none"><path d="M3 13Q78 -3 170 3L209 7l-11 2q19 1 21 4l-21-1 8 3Q90 8 2 20L8 16Z" fill="currentColor"/></svg></span></h1>
      <p class="hero-lead">Conheça as propostas para o país, acompanhe o que já foi feito e participe do debate.</p>
      ${searchField('Buscar proposta, tema ou autor', filtersFor().search, true)}
    </div>
  </section>
  <section class="shell spotlight" aria-label="Políticas federais em destaque" aria-roledescription="carrossel"></section>
  ${board()}
  <aside class="shell support-strip">${portrait('capivara')}<div>
    <h2>Apoie o Gov.git</h2><p>Veja como uma carteira pública pode tornar o uso das doações transparente.</p></div>
    <a class="button" href="#/doacoes">Simular doação ${icon('right')}</a>
  </aside>`;
}

function filtersFor(parentId = '', type = 'epic') {
  const key = `${parentId}/${type}`;
  if (!boardFilters.has(key)) boardFilters.set(key, { search: '', theme: '', stage: '' });
  return boardFilters.get(key);
}

function filterSelect(type, label, options, selected) {
  return `<label class="filter"><span class="sr-only">Filtrar por ${type === 'theme' ? 'tema' : 'etapa'}</span>
    <select id="${type}-filter"><option value="">${label}</option>
      ${options.map(option => `<option value="${option.id}" ${selected === option.id ? 'selected' : ''}>${escapeHtml(option.title ?? option.label)}</option>`).join('')}
    </select>${icon('down')}</label>`;
}

function boardKey() {
  return `<p class="board-key"><strong>Borda dos cartões</strong><span class="key-left">Esquerda</span><span class="key-right">Direita</span><span>Sem classificação partidária</span></p>`;
}

function overviewControls(filters) {
  return `<div class="overview-controls">
    <div class="section-heading"><h2 id="board-heading">Quadro de épicos</h2><span id="epic-total"></span>
      <button class="explain" aria-label="Como ler o quadro" title="Como ler o quadro" data-action="explain">${icon('info')}</button>
    </div>
    <div class="view-switch" role="group" aria-label="Organizar épicos">
      <button data-group="themes" aria-pressed="${grouping === 'themes'}">${icon('themes')}Por tema</button>
      <button data-group="stages" aria-pressed="${grouping === 'stages'}">${icon('stages')}Por etapa</button>
    </div>
    <div class="filter-group">
      ${filterSelect('theme', 'Todos os temas', [...themes.values()], filters.theme)}
      ${filterSelect('stage', 'Todas as etapas', stages, filters.stage)}
    </div>
  </div>
  <div id="filter-summary" hidden><span></span><button data-action="clear">Limpar filtros</button></div>`;
}

function explainBoard() {
  const count = kind => [...items.values()].filter(item => item.kind === kind).length;
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">Como ler o quadro</h2>
    <button type="button" class="close" aria-label="Fechar" data-action="close">×</button></div>
    <p>Um <strong>épico</strong> é uma proposta para o país. Abra o cartão para ver o nome registrado, a autoria, os trabalhos, as tarefas e as fontes.</p>
    <p>Os ${epics.length} épicos se distribuem por ${themes.size} temas. Em cada tema, os objetivos estão em ordem alfabética. Uma proposta pode aparecer em vários temas e conta uma só vez no total.</p>
    <p>O acervo acompanha leis, programas e atos federais. Uma tarefa prevista em lei fica em Backlog até que haja comprovação de execução. Na visão <strong>Por etapa</strong>, cada cartão aparece na última etapa documentada. A aprovação de um trabalho não significa que o épico inteiro foi realizado.</p>
    <p>A busca também encontra trabalhos e tarefas. O filtro de etapa do quadro principal sempre vale para o épico.</p>
    <p>O acervo reúne ${count('work')} trabalhos e políticas e ${count('task')} tarefas. A cor de cada painel identifica o tema. A borda indica a classificação do partido de quem propôs a medida.</p>
    ${boardKey()}`;
  dialog.showModal();
}

function board(parent, type = 'epic') {
  const parentId = parent?.id ?? '';
  const filters = filtersFor(parentId, type);
  const records = boardItems(parentId, type);
  const {title, search, suggest} = boardTypes[type];
  return `<section class="board ${parent ? 'child-board' : 'shell overview'}" id="quadro" data-board="${parentId}" data-board-type="${type}" tabindex="-1" aria-labelledby="board-heading">
    ${parent ? `<div class="section-heading">
      <h2 id="board-heading">${title}</h2>
      <button class="button" data-action="suggest-child">${suggest}</button>
    </div>
    ${records.length ? `<div class="toolbar">${searchField(search, filters.search)}${filterSelect('stage', 'Todas as etapas', stages, filters.stage)}</div>` : ''}`
    : overviewControls(filters)}
    ${records.length ? `<p class="sr-only" id="results-count" role="status"></p>
    <div id="columns" role="group"></div>${boardKey()}`
    : '<p class="empty">Ainda não há desdobramentos documentados neste quadro.</p>'}
  </section>`;
}

function searchKey(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function epicCount(n) {
  return `${n} ${n === 1 ? 'épico' : 'épicos'}`;
}

function goalCard(item) {
  const side = initial.partySides[item.party];
  return `<article class="card goal-card ${side ?? ''}">
    <h4><a href="${itemPath(item)}" title="${escapeHtml(item.title)}">${escapeHtml(item.goal || item.title)}${icon('next')}</a></h4>
    ${item.goal && filtersFor().search.trim() ? `<p class="card-goal">${escapeHtml(item.title)}</p>` : ''}
    <div class="goal-meta">${author(item, true)}${side ? `<span class="sr-only">${side}</span>` : ''}${status(item)}</div>
    ${matchingLinks(item)}
  </article>`;
}

function themeHeader(theme, count, directory = false) {
  const label = directory ? theme.title : theme.label;
  return `<a href="#/temas/${theme.id}" class="theme-header" title="Abrir ${escapeHtml(theme.title)}">
    <span class="theme-copy"><span class="theme-name">${escapeHtml(label)}</span>
    <span class="theme-count">${epicCount(count)} ${icon('right')}</span></span>
    <span class="spot" aria-hidden="true"></span>
  </a>`;
}

function themeGroups(matches, filters) {
  const filtered = filters.search.trim() || filters.theme || filters.stage;
  return [...themes.values()].map(theme => {
    if (filters.theme && filters.theme !== theme.id) return '';
    const records = matches.filter(item => item.themes.includes(theme.id));
    if (!records.length) return '';
    const more = !filtered && records.length > 3;
    const open = expandedThemes.has(theme.id);
    const cards = more ? records.slice(0,3) : records;
    return `<section class="theme-group" data-theme="${theme.id}" aria-labelledby="theme-${theme.id}">
      <h3 id="theme-${theme.id}">${themeHeader(theme, records.length)}</h3>
      <div class="goal-list">${cards.map(goalCard).join('')}
      ${more ? `<div class="more-list" id="more-${theme.id}" ${open ? '' : 'hidden'}>${records.slice(3).map(goalCard).join('')}</div>` : ''}</div>
      ${more ? `<button class="more-toggle" aria-expanded="${open}" aria-controls="more-${theme.id}" data-more="${theme.id}">
        <span>Ver mais ${epicCount(records.length - 3)}</span><span>Ver menos</span><span class="sr-only"> de ${escapeHtml(theme.label)}</span>${icon('down')}
      </button>` : ''}
    </section>`;
  }).join('');
}

function stageColumns(matches, filters) {
  return stages.filter(stage => !filters.stage || filters.stage === stage.id).map(stage => {
    const stageItems = matches.filter(item => item.stage === stage.id);
    return `<section class="column ${stage.id}" aria-label="${stage.label}">
      <h3 class="column-heading"><i></i>${stage.label}<span>${stageItems.length}</span></h3>
      <div class="column-cards">${stageItems.map(card).join('') || '<p class="empty">Nenhum item nesta etapa.</p>'}</div>
    </section>`;
  }).join('');
}

function filterRecords(records, filters, query) {
  const matches = [];
  for (const item of records) {
    if (filters.theme && !item.themes.includes(filters.theme)) continue;
    if (filters.stage && item.stage !== filters.stage) continue;
    if (!query || searchIndex.get(item.id).includes(query)) {
      matches.push(item);
    } else if (item.kind === 'epic') {
      // A busca mostra onde está a medida, sem mudar a etapa ou a autoria do épico.
      const hits = (descendants.get(item.id) ?? []).filter(child => searchIndex.get(child.id).includes(query));
      if (hits.length) matches.push({ ...item, hits });
    }
  }
  return matches;
}

function renderColumns() {
  const columns = content.querySelector('#columns');
  if (!columns) return;
  const {board: parentId, boardType} = columns.closest('[data-board]').dataset;
  const filters = filtersFor(parentId, boardType);
  const records = boardItems(parentId, boardType);
  const query = searchKey(filters.search.trim());
  const matches = filterRecords(records, filters, query);
  const byTheme = !parentId && grouping === 'themes';
  const tally = parentId ? `${matches.length} itens` : epicCount(matches.length);
  document.querySelector('#results-count').textContent = `Resultados da busca · ${tally}.`;
  if (!parentId) {
    document.querySelector('#epic-total').textContent = matches.length;
    const summary = document.querySelector('#filter-summary');
    summary.hidden = !(query || filters.theme || filters.stage);
    summary.querySelector('span').textContent = [
      `${matches.length} de ${epicCount(records.length)}`, themes.get(filters.theme)?.title,
      stages.find(stage => stage.id === filters.stage)?.label, query && `“${filters.search.trim()}”`,
    ].filter(Boolean).join(' · ');
    for (const button of content.querySelectorAll('[data-group]')) {
      button.setAttribute('aria-pressed', button.dataset.group === grouping);
    }
  }
  columns.setAttribute('aria-label', byTheme ? 'Épicos por tema' : 'Colunas por etapa');
  columns.tabIndex = byTheme ? -1 : 0;
  columns.className = byTheme ? 'theme-groups' : 'columns' + (filters.stage ? ' single-stage' : '');
  if (!matches.length && !parentId) {
    columns.innerHTML = '<div class="no-results"><h3>Nenhum épico encontrado</h3><p>Tente outra palavra ou limpe os filtros para ver todo o quadro.</p></div>';
  } else {
    columns.innerHTML = byTheme ? themeGroups(matches, filters) : stageColumns(matches, filters);
  }
}

function libraryRequest(route, data) {
  return request('library/'+route,data);
}

const stances = {
  tese: ['Tese', 'Apresenta ou defende a proposta'],
  antitese: ['Antítese', 'Questiona a proposta ou seus efeitos'],
  sintese: ['Síntese', 'Integra argumentos e propõe um caminho'],
  contexto: ['Contexto', 'Traz dados ou explica o assunto'],
};

function epicGuide(item) {
  const { impact, approach, indicator } = item.guide;
  const questions = [
    ['O que muda na minha vida?', impact],
    ['Como chegaremos lá?', approach],
    ['Como saberemos se funcionou?', indicator],
  ];
  return `<section class="epic-guide" data-theme="${item.coverTheme || item.themes[0]}" aria-label="Entenda a proposta">
    <div class="guide-grid">${questions.map(([question, answer]) => `
      <article><h2>${question}</h2>
      <p>${escapeHtml(answer)}</p></article>`).join('')}</div>
    <p class="guide-note">Resumo editorial com impactos esperados e indicadores sugeridos.
      <a href="${escapeHtml(httpUrl(item.source.url))}" target="_blank" rel="noopener noreferrer">Ler a proposta original ${icon('external')}</a> · <a href="${itemPath(item)}/apuracao">Conferir evidências</a></p>
    <div class="guide-library"><div><a href="${itemPath(item)}/aprofundar">Explorar leituras e vídeos ${icon('right')}</a>
      <span>Explore argumentos, contrapontos e sínteses.</span></div>
      <div id="epic-picks"><a href="${itemPath(item)}/votacao">Avaliar sugestões</a></div>
    </div>
  </section>`;
}

async function loadPicks(item) {
  const panel = content.querySelector('#epic-picks');
  if (!panel) return;
  try {
    const { rows } = await libraryRequest('epico-' + item.id);
    if (!panel.isConnected) return;
    const approved = rows.filter(row => row.published);
    const picks = ['Leitura','Vídeo'].map(format => approved.find(row => row.format === format)).filter(Boolean);
    if (picks.length) panel.innerHTML = picks.map(row => `<a href="${escapeHtml(httpUrl(row.url))}" target="_blank" rel="noopener noreferrer">
      <small>${row.format} · ${stances[row.stance][0]} · ${row.yes} a favor</small>${escapeHtml(row.title)} ${icon('external')}</a>`).join('');
    else panel.innerHTML = `<a class="button" href="${itemPath(item)}/votacao">Avaliar sugestões (${rows.length})</a>`;
  } catch { /* O link da votação continua acessível se a prévia falhar. */ }
}

function materialCard(row, epic) {
  const [label, explanation] = stances[row.stance];
  const reference = initial.epicMaterials?.find(seed => seed.epic === epic?.id && seed.url === row.url)?.reference;
  const link = httpUrl(row.url);
  return `<article class="post resource-card">
    <div class="material-meta"><span>${row.format}</span>${epic ? `<span class="stance ${row.stance}" title="${explanation}">${label}</span>` : ''}</div>
    <h3><a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.title)} ${icon('external')}</a></h3>
    <small>${link ? escapeHtml(new URL(link).hostname) : ''}${reference ? ` · <a href="${escapeHtml(httpUrl(reference))}" target="_blank" rel="noopener noreferrer">Origem do link</a>` : ''}</small>
    ${row.draft?'<small>Rascunho local · Revise em <a href="#/participar">Participar</a></small>':''}
    <p>${row.yes} a favor · ${row.total-row.yes} contra</p>
    <div class="item-actions">${[[1,'Recomendo'],[-1,'Não recomendo']].map(([choice,name]) =>
      `<button class="button compact" ${row.draft?'disabled':''} data-material="${row.id}" data-choice="${row.mine===choice ? 0 : choice}" aria-pressed="${row.mine===choice}">${name}</button>`).join('')}</div>
  </article>`;
}

async function loadLibrary(subject, queue = false, selected = {}) {
  const panel = document.querySelector('#theme-library');
  if (!panel) return;
  const epic = subject.kind === 'epic' ? subject : null;
  const key = epic ? 'epico-' + subject.id : subject.id;
  const root = epic ? itemPath(epic) : '#/temas/' + subject.id;
  const recommended = epic ? root + '/aprofundar' : root;
  const ballot = root + '/votacao';
  try {
    const data = await libraryRequest(key);
    if (!panel.isConnected) return;
    const visibleRows = entries => queue ? [...entries].sort((a,b) => b.id - a.id) : entries.filter(row => row.published);
    let rows;
    const choices = Object.entries(stances).map(([id, [name, hint]]) => `<option value="${id}">${name} · ${hint}</option>`).join('');
    panel.innerHTML = `<div class="library-head"><h2>Leituras e vídeos</h2>
      ${epic ? `<a href="https://www.youtube.com/results?search_query=${encodeURIComponent(epic.title + ' Brasil')}&amp;sp=CAMSAhAB" target="_blank" rel="noopener noreferrer">Buscar no YouTube por visualizações ${icon('external')}</a>` : ''}</div>
      <p data-rule></p>
      ${epic ? `<details class="stance-info"><summary>O que significam as posições no debate?</summary>
        <dl>${Object.values(stances).map(([n,h]) => `<div><dt>${n}</dt><dd>${h}.</dd></div>`).join('')}</dl>
        <p>Quem sugere classifica o material em relação a este épico. Os votos medem a utilidade da indicação. A verificação de fatos fica em <a href="${root}/apuracao">Apuração</a>.</p></details>` : ''}
      <nav class="item-tabs" aria-label="Biblioteca ${epic ? 'do épico' : 'do tema'}">
        <a href="${recommended}" ${queue ? '' : 'aria-current="page"'}>Recomendados</a>
        <a href="${ballot}" ${queue ? 'aria-current="page"' : ''}>Avaliar sugestões${epic ? ' <span data-count></span>' : ''}</a>
      </nav>
      <div class="toolbar material-filters">
      ${epic ? `<div id="stance-filter" role="group" aria-label="Posição no debate">
          <button type="button" class="stance" data-stance="">Todas <span></span></button>
          ${Object.entries(stances).map(([id,[name,hint]]) => `<button type="button" class="stance ${id}" data-stance="${id}" title="${hint}">${name} <span></span></button>`).join('')}
        </div>
        <select aria-label="Filtrar formato" id="format-filter"><option value="">Todos os formatos</option><option>Leitura</option><option>Vídeo</option></select>
      ` : ''}
      <details class="panel-form"><summary>Sugerir leitura ou vídeo</summary>
        <form id="material-form"><label>Formato<select name="format"><option>Leitura</option><option>Vídeo</option></select></label>
        ${epic ? `<label>Posição em relação ao épico<select name="stance" required><option value="">Escolha a posição</option>${choices}</select></label>` : ''}
        <label>Título<input name="title" required maxlength="160"></label>
        <label>Link<input name="url" type="url" required maxlength="2048"></label>
        <p class="local-note">${flat?'O link fica em rascunho até você confirmar o envio em Participar.':'O link e o título ficarão públicos na votação. Use apenas informações públicas.'}</p>
        <button class="button primary">${flat?'Salvar rascunho':'Enviar para votação'}</button><p role="alert"></p></form></details>
      </div><p data-library-error role="alert"></p><div class="resource-grid" aria-live="polite"></div>`;
    const grid = panel.querySelector('.resource-grid');
    const positions = panel.querySelectorAll('[data-stance]');
    const updateResults = ({rows:entries, threshold, quorum}) => {
      rows = visibleRows(entries);
      if (epic) panel.querySelector('[data-count]').textContent = '(' + entries.length + ')';
      panel.querySelector('[data-rule]').textContent = `Para entrar nos recomendados, o material precisa de mais de ${threshold}% de aprovação e ao menos ${quorum} ${quorum===1 ? 'voto' : 'votos'}. Os mais votados a favor no Gov.git aparecem primeiro.`;
      renderMaterials();
    };
    const renderMaterials = () => {
      const byFormat = rows.filter(row => !selected.format || row.format === selected.format);
      for (const button of positions) {
        const stance = button.dataset.stance;
        button.setAttribute('aria-pressed', stance === (selected.stance || ''));
        button.querySelector('span').textContent = byFormat.filter(row => !stance || row.stance === stance).length;
      }
      const matches = byFormat.filter(row => !selected.stance || row.stance === selected.stance);
      const empty = rows.length ? 'Não há materiais com esses filtros.' : queue ? 'A votação está aberta para novas sugestões.' : `Nenhum material atingiu o critério. <a href="${ballot}">Avaliar as sugestões disponíveis</a>.`;
      grid.innerHTML = matches.map(row => materialCard(row,epic)).join('') || `<p class="empty">${empty}</p>`;
    };
    if (epic) {
      for (const button of positions) button.onclick = () => {
        selected.stance = button.dataset.stance;
        renderMaterials();
      };
      const field = panel.querySelector('#format-filter');
      field.value = selected.format || '';
      field.onchange = () => { selected.format = field.value; renderMaterials(); };
    }
    updateResults(data);
    if(flat)panel.querySelector('[data-rule]').insertAdjacentHTML('afterend','<p class="local-note">Votos em rascunho não entram nos totais. <a href="#/participar">Revisar e enviar</a></p>');
    const materialForm=panel.querySelector('#material-form');
    if(!canParticipate){
      materialForm.closest('details').outerHTML='<button class="button compact" data-action="login">Entrar para sugerir material</button>';
    }
    materialForm.onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await libraryRequest('suggest', {theme:key,...Object.fromEntries(new FormData(form))});
        if (!panel.isConnected) return;
        if (queue) await loadLibrary(subject,true);
        else location.hash = ballot;
        showNotice(flat?.pendingNote||'Sugestão recebida para votação.');
      } catch (error) { form.querySelector('[role=alert]').textContent = error.message; }
      finally { button.disabled = false; }
    };
    grid.onclick = async event => {
      const button = event.target.closest('[data-material]');
      if (!button || !grid.contains(button)) return;
      if(!canParticipate)return signIn();
      const siblings = [...button.parentElement.querySelectorAll('button')];
      siblings.forEach(el => el.disabled = true);
      try {
        await libraryRequest('vote',{id:Number(button.dataset.material),choice:Number(button.dataset.choice)});
        const updated = await libraryRequest(key);
        if (grid.isConnected) {
          updateResults(updated);
          panel.querySelectorAll(`[data-material="${button.dataset.material}"]`)[siblings.indexOf(button)]?.focus({preventScroll:true});
          showNotice(flat?.pendingNote||(button.dataset.choice === '0' ? 'Voto retirado.' : 'Voto registrado.'));
        }
      } catch (error) { panel.querySelector('[data-library-error]').textContent=error.message; }
      finally { siblings.forEach(el => el.disabled = false); }
    };
  } catch (error) { panel.textContent=error.message; }
}

async function loadAdmin() {
  const panel=document.querySelector('#admin-settings');
  try {
    const {threshold,quorum,editable}=await libraryRequest('settings');
    panel.innerHTML=`<form class="panel-form"><h2>Bibliotecas dos temas e épicos</h2>
      <p>O percentual é o número de votos favoráveis dividido pelo total de votos a favor e contra de cada material. Um empate no limite mantém o material na votação.</p>
      <label>Percentual que deve ser superado (%)<input type="number" name="threshold" min="0" max="100" required value="${threshold}"></label>
      <label>Mínimo de votos por material<input type="number" name="quorum" min="1" max="10000" required value="${quorum}"></label>
      <p>${editable ? 'As alterações valem para todos os temas e épicos desta instalação.' : 'A edição é restrita à administração.'}</p>
      ${editable ? '<button class="button primary">Salvar configuração</button>' : ''}
      <p role="status"></p></form>`;
    const form=panel.querySelector('form');
    if (!editable) { for (const field of form.elements) field.disabled=true; return; }
    const queue=document.createElement('section');
    queue.className='suggestions page-panel';
    panel.append(queue);
    suggestionList(queue,suggestionContext(),true);
    form.onsubmit=async event=>{
      event.preventDefault();
      const button=form.querySelector('button');
      button.disabled=true;
      try {
        await libraryRequest('settings',{threshold:form.threshold.valueAsNumber,quorum:form.quorum.valueAsNumber});
        form.querySelector('[role=status]').textContent='Configuração aplicada a todos os temas.';
      } catch(error) {form.querySelector('[role=status]').textContent=error.message;}
      finally {button.disabled=false;}
    };
  } catch(error) {panel.textContent=error.message;}
}

function evidencePanel(item) {
  const records = [item];
  for (const parent of records) records.push(...(childrenByParent.get(parent.id) ?? []));
  const suggestions = actions(item).posts.filter(post=>post.type==='evidence');
  const register = records.map(record=>{
    const state = describe(record);
    const next = record.stageRecord?.follow ?? (record.stageRecord ? 'Conferir o registro e os desdobramentos na instância competente.' :
      record.evidenceType==='reportadas' ? 'Cruzar o relato com o instrumento assinado ou a prestação de contas.' :
      'Localizar o primeiro ato que iniciou a execução da proposta.');
    return `<article class="post"><small>${record.plan ? 'Plano' : kinds[record.kind]} · ${state}</small><h3><a href="${itemPath(record)}">${escapeHtml(record.title)}</a></h3>
      <p>${escapeHtml(record.actor)} · ${escapeHtml(record.source.label)}</p>
      <blockquote>${escapeHtml(record.source.quote)}</blockquote><a href="${escapeHtml(record.source.url)}">Fonte da ação</a>
      ${record.stageRecord ? ` · <a href="${escapeHtml(record.stageRecord.url)}">Registro de ${record.stageRecord.date.split('-').reverse().join('/')}</a>` : ''}
      <p>Próxima verificação · ${escapeHtml(next)}</p></article>`;
  }).join('');
  const related=(item.relatedEvidence ?? []).map(ev=>`<article class="post"><small>${ev.date} · ${escapeHtml(ev.state)}</small><h3>${escapeHtml(ev.title)}</h3>
    <p>${escapeHtml(ev.actor)} · ${escapeHtml(ev.scope)}</p><blockquote>${escapeHtml(ev.quote)}</blockquote>
    <a href="${escapeHtml(ev.url)}">${escapeHtml(ev.ref)}</a>${ev.reference ? ` · <a href="${escapeHtml(ev.reference)}">Publicação citada</a>` : ''}
    <p>Próxima verificação · ${escapeHtml(ev.follow)}</p></article>`).join('');
  const inquiry = item.investigation;
  return `<h2>Apuração do épico</h2>
    ${inquiry ? `<article class="source-panel">${portrait('anta')}<p class="eyebrow">Pergunta de apuração</p><h3>${escapeHtml(inquiry.question)}</h3><a href="${escapeHtml(inquiry.url)}">Onde investigar · ${escapeHtml(inquiry.where)}</a></article>` : ''}
    <details class="panel-form"><summary>Como investigar esta proposta</summary>
      <ol><li>Delimite a medida, o instrumento, a esfera e o período. Registre quem a divulgou e a redação original.</li>
      <li>Procure atos de designação, anúncios públicos, consultas, reuniões, deliberações, execução e prestação de contas, conforme o caso.</li>
      <li>Para cada ato, registre ator e papel, data, trecho, link e vínculo com a proposta. Diferencie antecedente, execução e contexto.</li>
      <li>Use “Proposta” para anúncio ou agenda, “Em andamento” para ato de início e “Realizada” para evidência da ocorrência daquele ato. Preserve a versão anterior e procure confirmação independente.</li></ol>
    </details><h3>Atos e documentos</h3>${register}
    ${related ? `<h3>Atos relacionados em outros períodos ou iniciativas</h3><p>O vínculo aqui é temático. Cada registro conserva seu instrumento, período e atribuição.</p>${related}` : ''}
    <h3>Evidências sugeridas</h3><button class="button" data-action="evidence">Indicar evidência</button>
    ${suggestions.map(post=>`<article class="post"><small>${flat?(post.draft?'Rascunho':'Contribuição'):'Em revisão'} · ${escapeHtml(post.kind)}</small><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.actor)} · ${escapeHtml(post.date)}</p>${postContent(post)}</article>`).join('')}`;
}

function stakeholderDirectory() {
  const entries = [...initial.stakeholders];
  for (const [name,actor] of actors) {
    const linked=[...items.values()].filter(item=>item.actor===name);
    if(name==='Legislação federal') continue;
    const existing=entries.find(entry=>name.includes('(MTST)') && entry.name.startsWith('MTST ·'));
    if (existing) continue;
    for (const area of new Set(linked.flatMap(item=>item.themes))) {
      const activities=linked.filter(item=>item.themes.includes(area));
      entries.push({name,area:themes.get(area).title,role:actorTypes.get(actor.type),activities,dimension:"autoria"});
    }
  }
  for (const record of items.values()) {
    for (const event of record.relatedEvidence ?? []) entries.push({dimension:"contexto",name:event.actor,area:themes.get(record.coverTheme||record.themes[0]).title,role:event.scope,activity:event.title+' · '+event.date,url:event.url,ref:event.ref,item:record.id});
  }
  const areas=[...new Set(entries.map(entry=>entry.area))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  return `<section class="page-intro directory-intro">
    <div class="orchard" aria-hidden="true">${portrait('mico')}</div>
    <p class="eyebrow"><i></i> Atores da política federal</p><h1>Quem participa</h1><p>Explore quem propôs, participou ou foi mencionado em uma atividade documentada.</p></section>
    <div class="participant-filters"><label>Área de atuação <select id="stake-area"><option value="">Todas as áreas</option>${areas.map(a=>`<option>${escapeHtml(a)}</option>`).join('')}</select></label>
    <label>Tipo de participação<select id="stake-role"><option value="">Todas as funções</option>${Object.entries({...roles,contexto:'Contexto histórico'}).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select></label></div>
    <p id="stake-empty" hidden>Nenhum vínculo encontrado para essa combinação de filtros.</p>
    ${areas.map(area=>`<section class="stake-group" data-area="${escapeHtml(area)}"><h2>${escapeHtml(area)}</h2><div class="resource-grid">
    ${entries.filter(e=>e.area===area).map(e=>`<article class="post" data-role="${e.dimension}"><small>${roles[e.dimension]??(e.activities?"Autoria ou ato":"Contexto histórico")}</small><h3>${escapeHtml(e.name)}</h3><p>${escapeHtml(e.role)}</p>
      ${e.activity ? `<p>${escapeHtml(e.activity)}</p>` : ''}
      ${e.url ? `<a href="${escapeHtml(e.url)}">${escapeHtml(e.ref)}</a>` : ''}${e.item ? ` · <a href="#/pauta/${e.item}">Registro no quadro</a>` : ''}
      ${e.activities ? `<ul>${e.activities.map(i=>`<li><a href="${itemPath(i)}">${escapeHtml(i.title)}</a></li>`).join('')}</ul>` : ''}
      </article>`).join('')}</div></section>`).join('')}`;
}

function themeDirectory() {
  return `<section class="page-intro directory-intro">${portrait('anta')}<p class="eyebrow"><i></i> Acervo público</p><h1>Temas</h1>
    <p>Explore os ${epics.length} épicos e as leituras e vídeos de cada área. Alguns épicos fazem parte de mais de um tema.</p></section>
    <div class="theme-groups directory">${[...themes.values()].map(theme => `
      <article class="theme-group" data-theme="${theme.id}">
        <h2>${themeHeader(theme, epics.filter(item => item.themes.includes(theme.id)).length, true)}</h2>
      </article>`).join('')}</div>`;
}

function themeDetails(theme) {
  const records = epics.filter(item => item.themes.includes(theme.id));
  return `<section class="page-intro topic-banner" data-theme="${theme.id}">
    <div>
      <a class="back" href="#/temas">← Todos os temas</a>
      <h1>${escapeHtml(theme.title)}</h1>
      <p>${epicCount(records.length)} · <button class="jump-link" data-action="library">Leituras e vídeos ↓</button></p>
    </div>
    <span class="spot" aria-hidden="true"></span>
  </section>
  <section class="detail-grid" aria-label="Épicos do tema"><h2 class="sr-only">Épicos do tema</h2>${records.map(card).join('')}</section>
  <section id="theme-library" class="page-panel" tabindex="-1" aria-label="Leituras e vídeos">Carregando a biblioteca…</section>`;
}

function source(item) {
  return `<aside class="source-panel">
    <p class="eyebrow"><i></i> Fonte pública</p>
    <h2>${escapeHtml(item.source.label)}</h2>
    ${author(item)}
    <blockquote>“${escapeHtml(item.source.quote)}”</blockquote>
    ${item.context ? `<p>${escapeHtml(item.context)}</p>` : ''}
    <a class="button" href="${escapeHtml(httpUrl(item.source.url))}" target="_blank" rel="noopener noreferrer">Ler documento <span aria-hidden="true">→</span></a>
  </aside>`;
}

function itemDetails(item, view) {
  const local = actions(item);
  const involved=participants.get(item.id)??[];
  const primaryLabel = item.plan ? 'Políticas do plano' : {epic: 'Trabalhos e políticas', work: 'Tarefas', task: 'Resumo'}[item.kind];
  const tabs = [
    ['resumo', primaryLabel],
    ...(item.plan ? [['tarefas', 'Tarefas do plano']] : []),
    ...(involved.length ? [['participantes','Quem participa']] : []),
    ...(item.kind === 'epic' ? [['aprofundar','Leituras e vídeos'], ['apuracao','Apuração']] : []), ['fundamentos', 'Fundamentos'], ['thread', 'Thread'], ['convites', 'Convites'],
  ];
  const tab = view === 'votacao' && item.kind === 'epic' ? 'aprofundar' : tabs.some(([id]) => id === view) ? view : 'resumo';
  const boardType = tab === 'tarefas' ? 'task' : tab === 'resumo' &&
    (item.plan ? 'policies' : {epic: 'work', work: 'task'}[item.kind]);
  const views = {
    apuracao: tab === 'apuracao' ? evidencePanel(item) : '',
    resumo: `<h2>Registro da tarefa</h2><p>${escapeHtml(item.source.label)} · ${escapeHtml(item.actor)}</p>`,
    fundamentos: `<h2>Fundamentos</h2><p>Envie materiais para complementar a fonte original. As sugestões aparecem na Thread.</p>
      <button class="button primary" data-action="basis">Sugerir fundamento</button>`,
    thread: `<h2>Thread</h2><p>Comentários, sugestões de fonte e pedidos de ajuste neste Site.</p>
      <button class="button" data-action="comment">Escrever comentário</button>
      <div class="posts">${thread(local)}</div>`,
    convites: `<h2>Convites sugeridos</h2><p>Indique um ator para comentar, contribuir ou assumir um compromisso.</p>
      <button class="button" data-action="invite">Sugerir convite</button>
      <div class="posts">${invites(local)}</div>`,
  };
  return `<section class="page-intro item-intro">
    ${item.kind === 'epic' ? `<div class="epic-art" data-theme="${item.coverTheme || item.themes[0]}" aria-hidden="true"><span class="spot"></span></div>` : ''}
    <nav class="breadcrumbs" aria-label="Caminho da pauta">
      <a href="#/">Quadro de épicos</a>
      ${ancestorsOf(item).map(ancestor => `<span aria-hidden="true">›</span><a href="${itemPath(ancestor)}${ancestor.plan && ancestor.id === item.parent && item.kind === 'task' ? '/tarefas' : ''}">${escapeHtml(ancestor.title)}</a>`).join('')}
    </nav>
    <div class="item-meta"><span class="eyebrow">${item.plan ? 'Plano' : kinds[item.kind]}</span>${status(item)}${themeLabels(item)}</div>
    <h1>${escapeHtml(item.title)}</h1>
    ${item.goal ? `<p class="item-goal"><strong>Onde queremos chegar?</strong> ${escapeHtml(item.goal)}.</p>` : ''}
    <p><strong>${nature[item.nature]}</strong> · ${escapeHtml(item.instrument)}</p>
    <p>${item.nature==='norma'||item.nature==='obrigacao'?'Fundamento':item.nature==='ato'?'Responsável pelo ato':'Proponente'} · ${escapeHtml(item.actor)}${item.party ? ` · ${escapeHtml(item.party)}` : ''}</p>
    ${item.stageRecord ? `<p>Registro de ${item.stageRecord.date.split('-').reverse().join('/')} · ${escapeHtml(item.stageRecord.text)} · <a href="${escapeHtml(item.stageRecord.url)}">Consultar registro</a></p>` : ''}

    <div class="item-actions">
      <button class="button primary" data-action="priority" aria-pressed="${local.priority}">${local.priority ? '♥ Prioridade apoiada' : '♡ Apoiar prioridade'}</button>
      ${mailEnabled?'<button class="button" data-action="subscribe">Acompanhar por e-mail</button>':''}
      <button class="button" data-action="adjust" aria-pressed="${Boolean(local.adjustment)}">${local.adjustment ? 'Editar voto de ajuste' : 'Precisa de ajustes'}</button>
    </div>
    ${flat?`<p class="local-note">${flat.counts(item.id)} · <a href="./editor/?file=${({epic:'epicos',work:'trabalhos',task:'tarefas'})[item.kind]}&amp;id=${item.id}">Propor edição</a></p>
    <p class="local-note">Suas alterações ficam neste navegador. <a href="#/participar">Revisar e enviar</a></p>`:`<p class="local-note">${!canParticipate?'Entre para participar. A consulta é aberta.':participation?'Seus comentários, convites e pedidos de ajuste ficam na sua conta.':'Banco de participação indisponível. Recarregue a página.'}</p>`}
  </section>
  <nav class="item-tabs" aria-label="Seções da pauta">
    ${tabs.map(([id,label]) => `<a ${id === tab ? 'aria-current="page"' : ''} href="${itemPath(item)}${id === 'resumo' ? '' : '/' + id}">${label}</a>`).join('')}
  </nav>
  ${tab==='participantes'?participantPanel(involved,escapeHtml):tab === 'aprofundar' ? '<section id="theme-library" class="page-panel" aria-label="Biblioteca do épico">Carregando a biblioteca…</section>' : boardType
    ? `${item.guide ? epicGuide(item) : ''}${board(item, boardType)}<div class="board-source">${source(item)}</div>`
    : `<div class="item-layout"><section class="item-body">${views[tab]}</section>${source(item)}</div>`}`;
}

function postContent(post) {
  const link = httpUrl(post.link);
  return `${post.text ? `<p>${escapeHtml(post.text)}</p>` : ''}
    ${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Abrir referência →</a>` : ''}`;
}

function thread(local) {
  const posts = local.posts.filter(post => post.type !== 'invite');
  if (local.adjustment?.text || local.adjustment?.link) {
    posts.unshift({ ...local.adjustment, label: 'Seu pedido de ajuste' });
  }
  return posts.map(post => `<article class="post"><strong>${escapeHtml(post.label)}</strong>${postContent(post)}</article>`).join('')
    || '<p class="empty">A Thread está vazia neste Site.</p>';
}

function invites(local) {
  return local.posts.filter(post => post.type === 'invite').map(post => `<article class="post">
    <strong>${escapeHtml(post.label)}</strong>${postContent(post)}
    <button class="button compact" ${post.draft?'disabled':''} data-action="invite-vote" data-id="${escapeHtml(post.id)}" aria-pressed="${Boolean(post.support)}">${post.support ? 'Convite apoiado' : 'Apoiar convite'}${flat?' · '+(post.count||0):''}</button>
  </article>`).join('') || '<p class="empty">Nenhum convite sugerido neste Site.</p>';
}

let stopCarousel;
function render() {
  stopCarousel?.();
  stopCarousel=undefined;
  if (!initial) {
    content.innerHTML = '<section class="page-intro"><h1>Acervo indisponível</h1><p>Recarregue a página para tentar novamente.</p></section>';
    return;
  }
  const [, page, key, tab] = location.hash.split('/');
  if(page==='agentes'||page==='contribuidores'){
    location.replace((flat?'./agentes/':'/agentes')+(page==='agentes'?'':'#contribuidores'));
    return;
  }
  content.classList.toggle('shell', Boolean(page));
  const theme = themes.get(key);
  activeItem = page === 'pauta' ? items.get(key) : undefined;
  const section = page === 'epicos' ? 'temas' : (['temas','atores','doacoes','admin','dados','participar'].includes(page) ? page : 'quadro');
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (!page) {
    content.innerHTML = home();
    const stopHero=startCarousel(content.querySelector('.hero'));
    const stopFeature=showcase(content.querySelector('.spotlight'),initial,participants,escapeHtml,author);
    stopCarousel=()=>{stopHero();stopFeature();};
    if(filtersFor().search.trim())content.querySelector('.spotlight').hidden=true;
    renderColumns();
    document.title = 'Gov.git · Quadro público';
  } else if (['temas', 'epicos'].includes(page) && !key) {
    content.innerHTML = themeDirectory();
    document.title = 'Temas · Gov.git';
  } else if (['temas', 'epicos'].includes(page) && theme) {
    content.innerHTML = themeDetails(theme);
    loadLibrary(theme,tab === 'votacao');
    document.title = `${theme.title} · Gov.git`;
  } else if (page === 'atores') {
    content.innerHTML = stakeholderDirectory();
    document.title = 'Quem participa · Gov.git';
  } else if (page === 'dados') {
    document.title = 'Dados abertos · Gov.git';
    dataPage(content, initial);
  } else if (page === 'doacoes') {
    donationsPage(content);
    document.title = 'Doações · Gov.git';
  } else if (flat && page === 'participar') {
    document.title='Minhas contribuições · Gov.git';
    flat.dashboard(content,escapeHtml);
  } else if (flat && page === 'admin') {
    location.replace('./editor/');
  } else if (page === 'admin' && session.admin) {
    content.innerHTML = '<section class="page-intro"><p class="eyebrow"><i></i> Configuração da plataforma</p><h1>Administração</h1><p><a href="#/dados">Baixar os CSVs e consultar o guia de edição do acervo</a></p></section><section id="admin-settings">Carregando configuração…</section>';
    document.title = 'Administração · Gov.git';
    loadAdmin();
  } else if (!flat && page === 'email' && ['confirm', 'unsubscribe'].includes(key)) {
    const label = key === 'confirm' ? 'Confirmar inscrição' : 'Cancelar inscrição';
    document.title = `${label} · Gov.git`;
    content.innerHTML = `<section class="page-intro"><h1>${label}</h1><button class="button primary" id="email-action">${label}</button><p role="status" id="email-result"></p></section>`;
    content.querySelector('#email-action').onclick = async event => {
      const button = event.currentTarget;
      const result = content.querySelector('#email-result');
      button.disabled = true;
      try {
        await emailAction(key, { token: tab });
        result.textContent = key === 'confirm' ? 'Inscrição confirmada.' : 'Inscrição cancelada.';
        button.hidden = true;
      } catch (error) {
        result.textContent = error.message;
        button.disabled = false;
      }
    };
  } else if (activeItem) {
    content.innerHTML = itemDetails(activeItem, tab);
    if (activeItem.kind === 'epic') {
      if (tab === 'aprofundar' || tab === 'votacao') loadLibrary(activeItem, tab === 'votacao');
      else loadPicks(activeItem);
    }
    renderColumns();
    document.title = `${activeItem.title} · Gov.git`;
  } else {
    content.innerHTML = '<section class="page-intro"><h1>Página não encontrada</h1><a href="#/">← Voltar ao quadro</a></section>';
    document.title = 'Página não encontrada · Gov.git';
  }
}

function suggestionContext() {
  return {dialog,themes,items,escapeHtml,httpUrl,legacy:[]};
}

function openForm(type) {
  if (type === 'subscribe' && !mailEnabled) {
    dialog.innerHTML = '<div class="dialog-heading"><h2 id="dialog-title">Acompanhar por e-mail</h2><button class="close" data-action="close" aria-label="Fechar">×</button></div><p>O envio de atualizações por e-mail ainda não foi habilitado nesta instalação.</p>';
    dialog.showModal();
    return;
  }
  const adjustment = activeItem ? actions(activeItem).adjustment : null;
  const linkField = (label, required = false, value = '') => `<label>${label}
    <input name="link" type="url" maxlength="2048" placeholder="https://" ${required ? 'required' : ''} value="${escapeHtml(value)}"></label>`;
  const textField = (label, required = false, value = '') => `<label>${label}
    <textarea name="text" maxlength="1600" rows="4" ${required ? 'required' : ''}>${escapeHtml(value)}</textarea></label>`;
  const fields = {
    subscribe: '<label>Seu e-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label>',
    evidence: `<label>Ato ou atividade<input name="title" required maxlength="160"></label>
      <label>Ator e papel<input name="actor" required maxlength="200"></label>
      <label>Data do registro<input name="date" type="date" required></label>
      <label>Situação indicada<select name="kind"><option>Proposta</option><option>Em andamento</option><option>Realizada</option></select></label>
      ${linkField('Documento ou publicação',true)}${textField('Trecho, localização e vínculo com o épico',true)}`,
    adjust: textField('Resumo do ajuste (opcional)', false, adjustment?.text)
      + linkField('Link de réplica (opcional)', false, adjustment?.link),
    basis: `<label>Tipo de material<select name="kind"><option>Texto</option><option>Link</option><option>Vídeo</option></select></label>
      ${textField('Texto ou contexto (opcional)')}${linkField('Link do material (quando aplicável)')}`,
    comment: textField('Comentário', true),
    invite: `<label>Pessoa ou organização<input name="actor" required maxlength="160"></label>
      <label>Objetivo<select name="kind"><option>Comentar</option><option>Contribuir</option><option>Assumir um compromisso</option></select></label>
      ${textField('Motivo do convite (opcional)')}`,
  };
  activeForm = type;
  dialog.innerHTML = `<form id="participation-form">
    <div class="dialog-heading"><h2 id="dialog-title">${formTitles[type]}</h2>
    <button type="button" class="close" aria-label="Fechar" data-action="close">×</button></div>
    <p class="local-note">${type === 'subscribe' ? 'Confirme o endereço para receber alterações publicadas neste item e em seus desdobramentos. Cada e-mail inclui um link para cancelar.' : flat?'O rascunho fica neste navegador. Revise em Participar antes de enviar.':'Este registro fica associado à sua conta.'}</p>
    ${fields[type]}
    <p class="form-error" role="alert"></p>
    <div class="dialog-actions">
      <button class="button primary" type="submit">${type === 'subscribe' ? 'Enviar confirmação' : flat?'Salvar rascunho':type === 'adjust' ? 'Registrar voto' : 'Salvar'}</button>
      ${type === 'adjust' && adjustment ? '<button class="button" type="button" data-action="withdraw">Retirar voto</button>' : ''}
    </div>
  </form>`;
  if (!dialog.open) dialog.showModal();
}

let saving = false;
async function persistItem(change,feedback) {
  if(saving || !participation) {
    showNotice(saving?'Aguarde o fim do envio.':'Recarregue a página antes de salvar.');
    return false;
  }
  const item=activeItem;
  const next={revision:0,...actions(item),...change};
  saving=true;
  try {
    if(flat)flat.save(item.id,change);
    else{
      const {revision}=await request('participation',{id:item.id,...next});
      participation.items[item.id]={...next,revision};
    }
    if(activeItem===item){
      const scroll=window.scrollY;
      render();
      window.scrollTo(0,scroll);
    }
    showNotice(flat?.pendingNote||feedback);
    return true;
  } catch(e) {
    const error=dialog.querySelector('.form-error');
    if(dialog.open && error)error.textContent=e.message;
    else showNotice(e.message);
    return false;
  } finally {saving=false;}
}

dialog.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.id !== 'participation-form') return;
  const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  const link = httpUrl(values.link);
  const error = form.querySelector('.form-error');
  if (values.link && !link) {
    error.textContent = 'Informe um link http ou https válido.';
    return;
  }
  const emptyRequired = [...form.querySelectorAll('[required]')].find(field => !values[field.name]);
  if (emptyRequired) {
    error.textContent = 'Preencha os campos obrigatórios.';
    emptyRequired.focus();
    return;
  }
  if (activeForm === 'subscribe') {
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await emailAction('subscribe', { email: values.email, item: activeItem.id });
      form.innerHTML = '<h2 id="dialog-title">Confira seu e-mail</h2><p>Se a inscrição precisar de confirmação, você receberá um link.</p><button type="button" class="button" data-action="close">Fechar</button>';
    } catch (failure) {
      error.textContent = failure.message;
      submit.disabled = false;
    }
    return;
  }
  if (activeForm === 'basis' && ((values.kind === 'Texto' && !values.text) || (values.kind !== 'Texto' && !link))) {
    error.textContent = values.kind === 'Texto' ? 'Escreva o fundamento em texto.' : 'Informe o link do material.';
    return;
  }
  const local = actions(activeItem);
  if (activeForm === 'adjust') {
    if(await persistItem({ adjustment: { text: values.text, link } }, 'Voto de ajuste registrado.')) dialog.close();
    return;
  }
  const label = {
    evidence: `Evidência para revisão · ${values.title || ''}`,
    basis: `Fundamento sugerido · ${values.kind}`,
    comment: 'Seu comentário',
    invite: `${values.actor} · ${values.kind}`,
  }[activeForm];
  const post = { id: crypto.randomUUID(), type: activeForm, label, text: values.text||'', link };
  if(flat&&activeForm==='invite')Object.assign(post,{actor:values.actor,kind:values.kind});
  if(flat&&activeForm==='basis')post.kind=values.kind;
  if (activeForm === 'evidence') Object.assign(post,{title:values.title,actor:values.actor,date:values.date,kind:values.kind});
  if (activeForm === 'invite' && local.posts.some(entry => entry.type === 'invite' && searchKey(entry.label) === searchKey(label))) {
    showNotice('Esse convite já foi sugerido neste Site.');
    return;
  }
  const target=activeItem;
  if(await persistItem({ posts:[...local.posts,post] },'Registrado neste Site.') && activeItem===target && form.isConnected){
    dialog.close();
    if(post.type==='basis')location.hash=`${itemPath(target)}/thread`;
  }
});

function scrollToPanel(panel) {
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

const menu = document.querySelector('.menu-toggle');
const header = document.querySelector('.site-header');
function toggleMenu(open) {
  header.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', open);
}
menu.addEventListener('click', () => {
  toggleMenu(!header.classList.contains('menu-open'));
  if (header.classList.contains('menu-open')) header.querySelector('nav a').focus();
});
header.addEventListener('focusout', event => {
  if (!header.contains(event.relatedTarget)) toggleMenu(false);
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target) && header.classList.contains('menu-open')) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('menu-open')) {
    toggleMenu(false);
    menu.focus();
  }
  if (dialog.open || event.ctrlKey || event.metaKey || event.altKey) return;
  const field = content.querySelector('.hero #search');
  if (!field) return;
  if (event.key === '/' && !event.target.matches('input, select, textarea, [contenteditable]')) {
    event.preventDefault();
    field.focus();
  } else if (event.key === 'Enter' && event.target === field) {
    scrollToPanel(content.querySelector('#quadro'));
  }
});

content.addEventListener('click', event => {
  const destination = event.target.closest('.overview a[href^="#/"]');
  if (destination && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    const columns = content.querySelector('#columns');
    const returnPoint = {
      top: window.scrollY,
      left: columns.scrollLeft,
      link: [...columns.querySelectorAll('a')].indexOf(destination),
      hash: destination.hash,
    };
    history.replaceState({ returnPoint }, '');
  }
  const toggle = event.target.closest('[data-group]');
  if (toggle && grouping !== toggle.dataset.group) {
    grouping = toggle.dataset.group;
    renderColumns();
  }
  const more = event.target.closest('[data-more]');
  if (more) {
    const id = more.dataset.more;
    const list = document.getElementById(more.getAttribute('aria-controls'));
    const open = list.hidden;
    if (open) expandedThemes.add(id);
    else expandedThemes.delete(id);
    more.setAttribute('aria-expanded', open);
    list.hidden = !open;
    const target = open ? list.querySelector('a') : more;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }
});

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if(!canParticipate && (Object.hasOwn(formTitles,action) ||
      ['login','priority','suggest','suggest-child','invite-vote','withdraw'].includes(action)))return signIn();
  if (action === 'suggest') return startInterview(suggestionContext());
  if (action === 'suggest-child' && activeItem) {
    const kind=button.closest('[data-board]').dataset.boardType==='task'?'task':'work';
    return startInterview(suggestionContext(),{parent:activeItem,kind});
  }
  if (action in formTitles && activeItem) openForm(action);
  if (action === 'close') dialog.close();
  if (action === 'explain') explainBoard();
  if (action === 'library') scrollToPanel(content.querySelector('#theme-library'));
  if (action === 'clear') {
    Object.assign(filtersFor(), { search: '', theme: '', stage: '' });
    const feature=content.querySelector('.spotlight');
    if(feature)feature.hidden=false;
    for (const field of content.querySelectorAll('#search, #theme-filter, #stage-filter')) field.value = '';
    renderColumns();
    content.querySelector('#quadro').focus({ preventScroll: true });
  }
  if (!activeItem) return;
  const local = actions(activeItem);
  if (action === 'priority') {
    await persistItem({ priority: !local.priority }, local.priority ? 'Apoio retirado.' : 'Prioridade apoiada neste Site.');
    document.querySelector('[data-action="priority"]')?.focus({ preventScroll: true });
  }
  if (action === 'withdraw') {
    dialog.close();
    persistItem({ adjustment: null }, 'Voto de ajuste retirado.');
  }
  if (action === 'invite-vote') {
    const posts = local.posts.map(post => post.id === button.dataset.id ? { ...post, support: !post.support } : post);
    persistItem({ posts }, 'Apoio ao convite atualizado.');
  }
});

content.addEventListener('input', event => {
  if (event.target.id === 'search') {
    const {board: parentId, boardType} = event.target.closest('[data-board]')?.dataset ?? {};
    filtersFor(parentId, boardType).search = event.target.value;
    const feature=content.querySelector('.spotlight');
    if(feature)feature.hidden=Boolean(event.target.value.trim());
    renderColumns();
  }
});
content.addEventListener('change', event => {
  if (event.target.matches('#stake-area,#stake-role')) {
    const area=content.querySelector('#stake-area').value,role=content.querySelector('#stake-role').value;
    let found=false;
    for (const group of content.querySelectorAll('[data-area]')) {
      for (const person of group.querySelectorAll('[data-role]')) person.hidden=Boolean(role && role!==person.dataset.role);
      group.hidden = Boolean((area && group.dataset.area!==area)||!group.querySelector('[data-role]:not([hidden])'));
      if(!group.hidden)found=true;
    }
    content.querySelector('#stake-empty').hidden=found;
  }
  if (event.target.id === 'stage-filter') {
    const {board: parentId, boardType} = event.target.closest('[data-board]').dataset;
    filtersFor(parentId, boardType).stage = event.target.value;
    renderColumns();
  }
  if (event.target.id === 'theme-filter') {
    filtersFor('').theme = event.target.value;
    renderColumns();
  }
});
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  content.focus();
});
window.addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  render();
  const point = history.state?.returnPoint;
  const columns = content.querySelector('.overview #columns');
  if (columns && point) {
    const link = columns.querySelectorAll('a')[point.link];
    if (link?.hash === point.hash) {
      columns.scrollLeft = point.left;
      window.scrollTo(0, point.top);
      link.focus({ preventScroll: true });
      return;
    }
  }
  content.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});
render();
