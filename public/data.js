import {flat} from './client.js';
import { portrait } from './mascots.js';

const groups = [
  ['Quadro de propostas', [
    ['temas', 'Temas'], ['epicos', 'Épicos'], ['trabalhos', 'Trabalhos, planos e políticas'],
    ['tarefas', 'Tarefas'], ['registros', 'Andamentos e decisões'],
  ]],
  ['Pessoas e fontes', [
    ['autores', 'Autores e organizações'], ['partidos', 'Partidos'],
    ['interessados', 'Partes interessadas'], ['evidencias', 'Evidências'], ['materiais', 'Leituras e vídeos'],
  ]],
];
const download = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';

export async function dataPage(content, catalog) {
  const count = kind => catalog.items.filter(i => i.kind === kind).length.toLocaleString('pt-BR');
  content.innerHTML = `<section class="page-intro directory-intro data-intro">
    ${portrait('anta')}
    <p class="eyebrow"><i></i> Transparência</p>
    <h1>Dados abertos</h1>
    <p>Explore as fontes do quadro e reutilize os dados em sua pesquisa ou planilha.</p>
    <p class="data-counts">${catalog.themes.length} temas · ${count('epic')} épicos · ${count('work')} trabalhos · ${count('task')} tarefas</p>
    <div class="data-actions">
      <a class="button primary" download href="./dados/acervo-csv.zip">${download} Baixar os 10 CSVs (ZIP)</a>
      <a class="button" href="./acervo.json">Consultar JSON</a>
      <a download href="./dados/LEIA-ME.md">Guia de edição</a>
      <a href="https://github.com/lucasa/gov-git" rel="noreferrer">Repositório no GitHub</a>
      <a href="${flat?'./agentes/':'/agentes'}">Contribuir com um agente</a>
      ${flat?'<a href="./editor/">Editar os CSVs</a>':''}
    </div>
  </section>
  <div class="data-files">${groups.map(([title,files])=>`<section>
    <h2>${title}</h2>
    <ul>${files.map(([key,label])=>`<li><a download href="./dados/${key}.csv">
      <span><strong>${label}</strong><small>${key}.csv</small></span>
      <span data-rows="${key}.csv"></span>${download}
    </a></li>`).join('')}</ul>
  </section>`).join('')}</div>
  <section class="data-source">
    <h2>Como o quadro é atualizado?</h2>
    <p>As mudanças nos CSVs passam por pull request. ${flat?'O GitHub Actions valida o acervo e gera as páginas a cada edição. A participação pública fica em um JSON separado.':'O portal confere os arquivos da revisão integrada antes de atualizar o banco de dados. Votos, comentários e sugestões da comunidade ficam fora dos arquivos.'}</p>
    <p><span data-revision></span><a href="./dados/manifesto.json">Conferir a versão e os códigos SHA-256</a></p>
  </section>`;

  const revision = content.querySelector('[data-revision]');
  const rows = content.querySelectorAll('[data-rows]');
  try {
    const response = await fetch('./dados/manifesto.json');
    if (!response.ok) throw new Error();
    const info = await response.json();
    const totals = new Map(info.files.map(f=>[f.file,f.rows]));
    for(const el of rows) {
      const n = totals.get(el.dataset.rows);
      if(Number.isInteger(n)) el.textContent = n.toLocaleString('pt-BR')+(n===1?' registro':' registros');
    }
    if(info.repository==='lucasa/gov-git' && /^[a-f0-9]{40}$/.test(info.commit)){
      const link=document.createElement('a');
      link.href='https://github.com/'+info.repository+'/commit/'+info.commit;
      link.textContent='GitHub · '+info.commit.slice(0,10);
      revision.replaceChildren(link,' · ');
    } else revision.textContent=(info.commit ? 'Git do site · '+info.commit.slice(0,10) : 'Edição '+info.edition.slice(0,10))+' · ';
  } catch {
    revision.textContent = 'Versão indisponível no momento. ';
  }
}
