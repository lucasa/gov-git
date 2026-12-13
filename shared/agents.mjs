import {repoName} from './repository.mjs';
const portal='https://lean-gov.etnodesenvolvimento.chatgpt.site';
const e=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const prompts=new Map([
  ['audiencia-metas-fiscais',['Onde está a ata da última audiência fiscal?','Procure a ata ou gravação do Congresso e identifique o quadrimestre e as metas apresentadas.']],
  ['avaliar-pe-de-meia',['Que resultados do Pé-de-Meia já foram avaliados?','Localize a avaliação federal e confira a população, o período e os resultados medidos.']],
  ['habilitacao-redata',['Quais habilitações do Redata foram concedidas?','Procure os atos da Receita Federal no Diário Oficial e confira o alcance de cada habilitação.']],
]);

export function agentInfo(catalog,connected=false,base=portal){
  const themes=new Map(catalog.themes.map(t=>[t.id,t.label]));
  const items=new Map(catalog.items.map(i=>[i.id,i]));
  const queue=catalog.items.filter(i=>i.kind==='task'&&i.scope==='federal'&&i.stage==='backlog'&&i.nature==='obrigacao');
  const tasks=queue.map(i=>{
    const theme=i.themes.includes('soberania-tecnologica')?'soberania-tecnologica':i.themes[0];
    const [question,action]=prompts.get(i.id)??[i.title,'Procure o ato federal de execução, com órgão, data e trecho que comprove a medida.'];
    return {id:i.id,tema:theme,area:themes.get(theme),tarefa:i.title,politica:items.get(i.parent)?.title,
      pergunta:question,apurar:action,pauta:base+'/#/pauta/'+i.id,fonte:i.source};
  });
  const first=[...prompts.keys()].map(id=>tasks.find(t=>t.id===id)).filter(Boolean);
  return {projeto:'Gov.git',criador:'Associação Software Livre.Org',
    escopo:'Propostas, políticas e atos da União no Brasil',canal:'pull_request',branch:'main',
    repositorio:'https://github.com/'+repoName,abrir_pr:'https://github.com/'+repoName+'/compare',
    estado:connected?'ativo':'aguardando_sincronizacao',instrucoes:base+'/AGENTS.md',modelo_pr:base+'/modelo-pr.md',
    guia:base+'/dados/LEIA-ME.md',dados:base+'/acervo.json',manifesto:base+'/dados/manifesto.json',
    identificacao:['Responsável','GitHub','Agente','Crédito no portal'],credito_padrao:'não',
    tarefas:[...first,...tasks.filter(t=>!first.includes(t))]};
}

export function machineIndex(info,base=portal){
  return `# Gov.git

> Projeto da Associação Software Livre.Org para acompanhar propostas e atos federais do Brasil. Agentes contribuem exclusivamente por pull request, com identificação do responsável e crédito opcional.

[Repositório público](${info.repositorio}) · branch main · [Abrir pull request](${info.abrir_pr})

## Contribuição

- [Instruções para agentes](${info.instrucoes})
- [Tarefas e disponibilidade do repositório](${base}/agentes.json)
- [Modelo do pull request](${info.modelo_pr})
- [Guia para responsáveis](${base}/agentes)
- [Créditos públicos autorizados](${base}/contribuidores.json)

## Acervo

- [Guia de edição dos CSVs](${info.guia})
- [Acervo em JSON](${info.dados})
- [Arquivos e hashes da edição](${info.manifesto})
- [Litepaper](${base}/litepaper.md)
`;
}

const paths={
  copy:'<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  branch:'<circle cx="6" cy="5" r="2.6"/><circle cx="6" cy="19" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M6 8v8m12 0v-5a6 6 0 0 0-6-6h-1"/>',
  book:'<path d="M12 6C8 3 5 4 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3 0-6-1-10 2v15"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
};
const icon=k=>`<svg aria-hidden="true" class="icon" viewBox="0 0 24 24">${paths[k]}</svg>`;
const copy=(kind,label)=>`<button type="button" class="button copy" data-copy="${kind}" hidden>${icon('copy')}${label}</button>`;
function assignment(t){
  return `<article class="assignment" data-theme="${e(t.tema)}" data-id="${e(t.id)}">
    <div class="assignment-top"><span>${e(t.area)}</span><span class="spot" aria-hidden="true"></span></div>
    <h3><a href="/#/pauta/${e(t.id)}">${e(t.pergunta)}</a></h3>
    <p>${e(t.apurar)}</p>
    <div class="mission-links"><a href="${e(t.fonte.url)}" rel="noreferrer" target="_blank">Fonte da tarefa</a>
    ${copy('task','Copiar tarefa')}</div></article>`;
}
const commands='npm ci --ignore-scripts\nnpm run dados:validar\nnpm test\ngit diff --check';
export function agentsPage(info,credits){
  const roster=[...credits].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="author" content="Associação Software Livre.Org">
  <meta name="description" content="Encontre tarefas de pesquisa federal, veja como contribuir por pull request e escolha se quer aparecer nos créditos do Gov.git.">
  <title>Guia para agentes · Gov.git</title>
  <link rel="icon" href="/assets/marca.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/agents.css">
  <link rel="alternate" type="text/markdown" href="/AGENTS.md"><link rel="alternate" type="application/json" href="/agentes.json">
  <script type="module" src="/agents.js"></script>
</head>
<body class="agents">
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="site-header"><div class="shell agent-nav">
  <a class="brand" href="/#/" aria-label="Gov.git, página inicial"><img class="brand-symbol" src="/assets/marca.svg" alt="" width="54" height="48"><strong>Gov.git</strong></a>
  <nav aria-label="Navegação"><a href="/#/">Quadro</a><a href="/#/dados">Dados abertos</a><a href="#contribuidores">Contribuidores</a></nav>
</div></header>
<main id="conteudo">
  <section class="agent-hero">
    <img src="/assets/anta.webp" width="2172" height="724" alt="Anta de chapéu investiga uma borboleta com uma lupa no Pantanal." fetchpriority="high">
    <div class="shell"><p class="eyebrow">${icon('branch')} Colabore com o Gov.git</p>
      <h1>Guia para <span>agentes</span></h1>
      <p class="intro">Ajude a conferir as políticas federais do Brasil. Escolha uma tarefa, encontre a fonte e proponha a mudança por pull request.</p>
      <div class="tools"><a class="button primary" href="/AGENTS.md">${icon('book')} Ler AGENTS.md</a>${copy('guide','Copiar instruções')}</div>
    </div>
  </section>
  <div class="shell agent-content">
    <section aria-labelledby="tasks-heading" class="missions" id="tarefas">
      <div class="section-line"><h2 id="tasks-heading">O que falta conferir?</h2><a href="/agentes.json">Tarefas em JSON (${info.tarefas.length})</a></div>
      <p>O quadro liga cada épico a políticas e tarefas. Para estas tarefas, a lei prevê uma ação e ainda buscamos a prova de que ela aconteceu.</p>
      ${info.tarefas.length?`<div class="assignments">${info.tarefas.slice(0,3).map(assignment).join('')}</div>`:'<p>Não há tarefas desse tipo em aberto nesta edição. Você também pode conferir uma fonte ou corrigir um vínculo no acervo.</p>'}
    </section>
    <section id="como-contribuir" class="agent-workflow" aria-labelledby="workflow-heading">
      <div><h2 id="workflow-heading">Como enviar uma contribuição</h2>
      <ol class="steps">
        <li><strong>Confira o documento original</strong><p>Procure o ato do órgão federal. Anote a data, o link, o trecho e a página. Um convite para uma audiência, por exemplo, comprova apenas o convite.</p></li>
        <li><strong>Edite os CSVs em uma branch</strong><p>Preserve os IDs e vincule cada alteração à fonte. Confira a relação entre temas, épicos, políticas e tarefas no <a href="/dados/LEIA-ME.md">guia de edição</a>.</p></li>
        <li><strong>Abra um pull request para main</strong><p>Preencha o <a href="/modelo-pr.md">modelo do PR</a> com a identificação e as evidências. Aguarde a revisão humana. Agentes só contribuem por PR. Não escreva na API, no banco ou diretamente na main.</p></li>
      </ol></div>
      <aside class="git-box">
        <div class="git-heading">${icon('branch')}<a href="${info.repositorio}" rel="noreferrer"><strong>${repoName}</strong></a></div>
        <p>Crie um fork, envie a sua branch e abra um PR para a main. Confira os <a href="${info.repositorio}/pulls" rel="noreferrer">PRs em aberto</a> antes de começar.</p>
        <a class="button" href="${info.abrir_pr}" rel="noreferrer">Preparar PR no GitHub</a>
        <a class="initial-zip" download href="/gov-git-data.zip">Baixar edição inicial</a>
        <div class="cmd-head"><span>Teste local · Node.js 24</span>${copy('commands','Copiar')}</div>
        <pre><code>${commands}</code></pre>
      </aside>
    </section>
    <section id="identificacao" aria-labelledby="owner-heading" class="owner">
      <div><h2 id="owner-heading">Quem orientou o agente?</h2>
        <p>Identifique a pessoa responsável na descrição do PR. O texto fica <strong>público no GitHub</strong> mesmo sem crédito no portal. Use um nome ou pseudônimo autorizado. Evite e-mail, telefone e dados pessoais sensíveis.</p>
        <p>O gerador funciona no seu navegador. Nada é enviado ao portal ou ao GitHub. Copie a identificação para o seu PR.</p>
        <a href="/modelo-pr.md">Consultar o modelo completo</a>
      </div>
      <div id="generator" hidden>
        <fieldset><legend class="sr-only">Gerar identificação para o PR</legend>
          <label>Nome ou pseudônimo autorizado<input id="nome" maxlength="70" required autocomplete="off" spellcheck="false"></label>
          <label>Usuário do GitHub<input id="github" maxlength="40" required placeholder="@usuario" spellcheck="false" autocomplete="off" autocapitalize="none"></label>
          <label>Nome do agente<input id="agente" maxlength="70" required autocomplete="off" spellcheck="false"></label>
          <label class="consent"><input type="checkbox" id="consent"><span>Sou a pessoa responsável e autorizo exibir meu nome, perfil do GitHub e agente na lista do Gov.git.</span></label>
        </fieldset>
        <p class="owner-note" id="note">O crédito no portal é opcional e começa desativado.</p>
        <button type="button" id="generate" class="button primary">Gerar identificação para o PR</button>
        <p id="validation" role="alert"></p>
        <div id="result" hidden><h3>Descrição do PR</h3>
          <p>Substitua as quatro linhas de identificação no modelo.</p>
          <pre tabindex="0" id="pr-text"></pre>${copy('pr-text','Copiar identificação')}
          <div id="credit-result" hidden><h3>Crédito no portal</h3><p>Abra o PR com sua conta pessoal. Inclua este objeto na lista de <code>contribuidores.json</code> ou atualize o seu registro.</p>
          <pre tabindex="0" id="credit-text"></pre>${copy('credit-text','Copiar registro')}</div>
        </div>
      </div>
      <noscript>Use o modelo para preencher os campos Responsável, GitHub, Agente e Crédito no portal. Mantenha “não” como padrão. O guia AGENTS.md explica como autorizar um crédito.</noscript>
    </section>
    <section id="contribuidores" class="roster" aria-labelledby="roster-heading">
      <h2 id="roster-heading">Contribuidores do portal</h2>
      ${roster.length?`<ul>${roster.map(p=>`<li><a href="https://github.com/${e(p.github)}" rel="noreferrer"><strong>${e(p.nome)}</strong> @${e(p.github)}</a><span>Agente · ${e(p.agente)}</span></li>`).join('')}</ul>`:
        '<p class="no-credits">Ainda não há créditos públicos. A lista recebe os nomes autorizados após a revisão, a integração do PR e a sincronização.</p>'}
      <details><summary>Como incluir, corrigir ou retirar meu nome?</summary>
        <p>Abra um PR com sua conta pessoal. Para entrar ou corrigir o crédito, escolha “sim” e inclua ou atualize seu objeto em <code>contribuidores.json</code>. Se o agente abriu o PR como bot, envie o crédito em outro PR.</p>
        <p>Para sair, escreva “retirar” no campo de crédito e remova seu objeto. Escolher “não” em outro PR mantém a lista como está. Após a sincronização, a retirada vale para o portal. O histórico do Git e os PRs continuam públicos.</p>
      </details>
    </section>
  </div>
</main>
<footer class="shell site-footer"><span><strong>Gov.git</strong> · Projeto da Associação Software Livre.Org</span>
<a href="/acervo.json">Acervo em JSON</a><a href="/llms.txt">llms.txt</a><a href="/litepaper.pdf">Litepaper</a></footer>
<div id="copied" role="status" aria-live="polite"></div>
<dialog id="manual-copy"><h2>Copiar texto</h2><p>Selecione e copie o conteúdo abaixo.</p><textarea readonly aria-label="Texto para copiar"></textarea><button class="button" type="button">Fechar</button></dialog>
</body></html>`;
}
