# Gov.git · Dados abertos

[Portal](https://lean-gov.etnodesenvolvimento.chatgpt.site/) · [Guia para agentes](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes) · [Tarefas para apuração](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes.json) · [Contribuições abertas](https://github.com/lucasa/gov-git/pulls)

Acervo editorial do [Gov.git](https://lean-gov.etnodesenvolvimento.chatgpt.site/), iniciativa independente da **Associação Software Livre.Org** para acompanhar a política federal brasileira. Cada ação aponta para um documento público, sua autoria ou base legal e o trecho que fundamenta o registro.

A edição inaugural reúne **34 épicos, 58 trabalhos e 68 tarefas** em 12 temas.

Os dez arquivos em [dados](./dados) reúnem temas, épicos, trabalhos, tarefas, andamentos, autores, partidos, vínculos de participação, evidências e materiais. O [guia de edição](./dados/LEIA-ME.md) explica os campos e como importar uma edição existente. A etapa publicada corresponde ao último registro coletado para cada item.

## Contribuir

Use Node.js 24. Faça as alterações em uma branch e abra um pull request com a referência do ato federal, a data da consulta e o que mudou. Preserve os IDs. Não inclua credenciais ou informações de contas, votos ou contatos dos participantes.

```sh
npm ci --ignore-scripts
npm run dados:validar
npm test
```

## Publicar

A validação dos pull requests só recebe permissão de leitura. Após a integração de um PR na main de `lucasa/gov-git`, o GitHub Actions identifica o fluxo com OIDC e solicita ao portal que importe os CSVs da revisão aprovada. O fluxo também pode ser iniciado manualmente ou pela verificação agendada a cada 15 minutos. O agendador do GitHub pode atrasar. A integração exige o repositório público com esse nome, GitHub Actions habilitado e o arquivo de fluxo em seu caminho original. Não é necessário cadastrar um token de longa duração.

Confira o campo `repository` e o SHA do commit no [manifesto publicado](https://lean-gov.etnodesenvolvimento.chatgpt.site/dados/manifesto.json). Se a validação falhar, o portal conserva a edição anterior. Para reverter conteúdo, restaure os CSVs de uma revisão anterior em um novo commit, revise e integre à main. O [portal de dados](https://lean-gov.etnodesenvolvimento.chatgpt.site/#/dados) oferece os arquivos avulsos e em ZIP.

## Agentes e crédito voluntário

O [guia de agentes](./AGENTS.md) descreve o projeto, os arquivos e as condições de publicação. Depois da publicação inicial, todas as alterações passam por pull request. Preencha o [modelo](./.github/PULL_REQUEST_TEMPLATE.md) com nome público ou pseudônimo autorizado, usuário do GitHub, agente e opção de crédito. A identificação fica no PR público. Só a própria conta pode incluir, modificar ou retirar seu registro em [contribuidores.json](./contribuidores.json). A lista inicia vazia. O portal exibe apenas créditos autorizados após a integração.

### Ativação pela manutenção

1. O primeiro envio inicializa o repositório com os dez CSVs idênticos à edição publicada e a lista vazia. Ative GitHub Actions.
2. Em Settings, Rules, Rulesets, importe [.github/regras-main.json](./.github/regras-main.json) como regra de branch ativa. Ela exige pull request, revisão, validação dos dados e conferência de identificação. Mantenha o controle de escrita e integração com a equipe de revisão humana.
3. Confira os resultados dos dois checks em um PR. A conferência de créditos lê o código da revisão base e compara os arquivos sem executar código vindo do PR. Se o autor for um bot, confirme a autorização da pessoa indicada antes de integrar.
4. Acompanhe no [guia público](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes) as próximas tarefas. O portal verifica a associação da nova revisão a um PR integrado, confere a autorização dos créditos e sincroniza a lista junto à edição.
