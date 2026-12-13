# Gov.git

[Portal](https://lean-gov.etnodesenvolvimento.chatgpt.site/) · [Guia para agentes](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes) · [Tarefas para apuração](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes.json) · [Contribuições abertas](https://github.com/lucasa/gov-git/pulls)

O Gov.git é uma iniciativa independente da **Associação Software Livre.Org** para acompanhar a política federal brasileira. Este repositório reúne a aplicação e o acervo editorial do portal. Cada ação aponta para um documento público, sua autoria ou base legal e o trecho que fundamenta o registro.

A edição inaugural reúne **34 épicos, 58 trabalhos e 68 tarefas** em 12 temas.

Os dez arquivos em [dados](./dados) reúnem temas, épicos, trabalhos, tarefas, andamentos, autores, partidos, vínculos de participação, evidências e materiais. O [guia de edição](./dados/LEIA-ME.md) explica os campos e como importar uma edição existente. A etapa publicada corresponde ao último registro coletado para cada item.

## Edição estática

O GitHub Actions transforma os CSVs revisados em HTML, JavaScript e JSON. O pacote inclui o portal interativo, fichas individuais para leitura sem JavaScript, o guia para agentes, a biblioteca e um editor com prévia das alterações.

```sh
npm ci --ignore-scripts
npm run test:static
python3 -m http.server 5173 --bind 127.0.0.1 --directory dist/static
```

Abra [o portal](http://127.0.0.1:5173/) ou [o editor](http://127.0.0.1:5173/editor/). A hospedagem requer somente os arquivos de `dist/static/`. Os rascunhos ficam no navegador. O serviço de participação autenticada, o agendamento de lotes e o deploy no Pages são opcionais e começam desativados. O [guia de publicação e curadoria](./participacao/README.md) detalha cada opção e as diferenças em relação ao Sites.

### Entrar e editar no Gov.git

Com o [login social](./server/README.md) configurado, a pessoa entra pelo portal, salva rascunhos privados e envia a ficha ao servidor de agrupamento. A automação propõe o diff dos CSVs para revisão por PR. O GitHub serve como repositório e canal de revisão. A pessoa pode contribuir sem conhecer Git. A instalação também pode manter só a edição local.

## Executar a versão do Sites com D1

Use Node.js 24 com npm. A partir da raiz do repositório, execute os comandos abaixo.

```sh
npm ci --ignore-scripts
npm test
npm run dev
```

Abra [localhost na porta 5173](http://127.0.0.1:5173). O comando de desenvolvimento compila o portal, aplica as migrações pendentes no D1 local e inicia o Worker. Para usar outra porta, defina `PORT`. Para preparar somente o banco, execute `npm run db:local`. O estado do ambiente de desenvolvimento fica em `.wrangler/`.

O modo local permite consultar o acervo sem credenciais. A autenticação do portal publicado depende do gateway do Sites. A configuração administrativa fica no ambiente de hospedagem. Mantenha o servidor de desenvolvimento em loopback.

## Onde trabalhar

| Caminho | Conteúdo |
| --- | --- |
| [public/](./public/) e [ui/](./ui/) | Interface, páginas, animações, ilustrações, fontes e litepaper |
| [static/](./static/) | Editor, rascunhos e interface de participação da edição estática |
| [participacao/](./participacao/) | Conteúdo público revisado, totais e instruções da manutenção |
| [server/](./server/) | Serviço opcional de participação autenticada |
| [worker/](./worker/) | Rotas, persistência, participação e sincronização com GitHub |
| [drizzle/](./drizzle/) | Migrações SQL para o D1. Para evoluir o esquema, adicione uma nova migração numerada |
| [dados/](./dados/) | Fonte única dos dez CSVs usados pelo quadro |
| [shared/](./shared/) | Esquema de dados, créditos e guia de agentes |
| [scripts/](./scripts/) e [build.mjs](./build.mjs) | Importação, validação, desenvolvimento local e compilação |
| [test/](./test/) | Testes de dados, API, D1, contribuições e sincronização |

O build serve [AGENTS.md](./AGENTS.md), o [modelo de PR](./.github/PULL_REQUEST_TEMPLATE.md) e o [validador de créditos](./shared/contributions.mjs) a partir das fontes do repositório. O arquivo `public/gov-git-data.zip` preserva a edição inaugural para download. Edite os dados atuais em `dados/`.

## Contribuir

Faça as alterações em uma branch e abra um pull request. Para código, informe o comportamento alterado e como foi testado. Para dados, inclua a referência do ato federal, a data da consulta e o que mudou. Preserve os IDs. Não inclua credenciais ou informações de contas, votos ou contatos dos participantes.

```sh
npm ci --ignore-scripts
npm run dados:validar
npm test
```

## Como publicar

### Código do portal no Sites

O GitHub Actions compila e testa o código nos PRs. Depois da integração na `main`, o fluxo guarda o Worker e as migrações em um artefato identificado pelo SHA do commit. O código continua disponível no histórico Git após expirar o artefato.

A publicação da aplicação é uma operação separada no Sites. Em uma sessão de manutenção autorizada, use a revisão aprovada da `main` como fonte do Site existente. Preserve o manifesto de hospedagem, a associação do D1 com o nome `DB`, os segredos e a audiência do portal. Compile com `npm ci --ignore-scripts` e `npm test`, confira o Worker e as migrações com os checksums do artefato e publique pelo Sites. Registre o SHA de origem junto à versão publicada. Uma alteração de código no GitHub por si só não troca a aplicação em produção.

A primeira importação corresponde à versão 6 do portal, de 13 de dezembro de 2026. O SHA-256 do arquivo compilado `dist/server/index.js` nessa edição é `ed2d36302887d25ee3db10f3af56bfc6b3b0df3c2b247e19b3b8f06eaa7bd56a`. Os arquivos do banco, tokens e configurações privadas da hospedagem ficam fora do Git.

### Acervo e créditos no Sites

A validação dos pull requests só recebe permissão de leitura. A conferência agendada usa os testes editoriais e de créditos. Após a integração de um PR na main de `lucasa/gov-git`, o GitHub Actions identifica o fluxo com OIDC e solicita ao portal que importe os CSVs da revisão aprovada. O fluxo também pode ser iniciado manualmente ou pela verificação agendada a cada 15 minutos. O agendador do GitHub pode atrasar. A integração exige o repositório público com esse nome, GitHub Actions habilitado e o arquivo de fluxo em seu caminho original. Não é necessário cadastrar um token de longa duração.

Confira o campo `repository` e o SHA do commit no [manifesto publicado](https://lean-gov.etnodesenvolvimento.chatgpt.site/dados/manifesto.json). Se a validação falhar, o portal conserva a edição anterior. Para reverter conteúdo, restaure os CSVs de uma revisão anterior em um novo commit, revise e integre à main. O [portal de dados](https://lean-gov.etnodesenvolvimento.chatgpt.site/#/dados) oferece os arquivos avulsos e em ZIP.

## Agentes e crédito voluntário

O [guia de agentes](./AGENTS.md) descreve o projeto, os arquivos e as condições de publicação. Depois da publicação inicial, todas as alterações passam por pull request. Preencha o [modelo](./.github/PULL_REQUEST_TEMPLATE.md) com nome público ou pseudônimo autorizado, usuário do GitHub, agente e opção de crédito. A identificação fica no PR público. Só a própria conta pode incluir, modificar ou retirar seu registro em [contribuidores.json](./contribuidores.json). A lista inicia vazia. O portal exibe apenas créditos autorizados após a integração.

### Ativação pela manutenção

1. O primeiro envio inicializa o repositório com os dez CSVs idênticos à edição publicada e a lista vazia. Ative GitHub Actions.
2. Em Settings, Rules, Rulesets, importe [.github/regras-main.json](./.github/regras-main.json) como regra de branch ativa. Ela exige pull request, revisão, validação dos dados e conferência de identificação. Mantenha o controle de escrita e integração com a equipe de revisão humana.
3. Confira os resultados dos dois checks em um PR. A conferência de créditos lê o código da revisão base e compara os arquivos sem executar código vindo do PR. Se o autor for um bot, confirme a autorização da pessoa indicada antes de integrar.
4. Acompanhe no [guia público](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes) as próximas tarefas. O portal verifica a associação da nova revisão a um PR integrado, confere a autorização dos créditos e sincroniza a lista junto à edição.
