# Dados do Gov.git

O Gov.git lê dez arquivos CSV em `dados/`. Eles descrevem o acervo editorial. Não inclua e-mails, identificadores de visitantes, credenciais, votos, comentários ou sugestões em triagem. Os arquivos e suas alterações publicadas ficam disponíveis para download.

## Como editar

1. Trabalhe em uma cópia do repositório editorial. Com Node 24, execute `npm ci` na raiz. Edite os arquivos em `dados/` ou importe uma edição conforme descrito a seguir.
2. Edite os arquivos como texto UTF-8. A primeira linha contém os nomes das colunas. Preserve esses nomes. A ordem das colunas é livre. Use vírgula como separador, ou ponto e vírgula em planilhas brasileiras. Use aspas duplas para campos com separadores e quebras de linha. Duplique aspas internas. Importe IDs, datas e siglas como texto. São aceitos BOM e finais de linha de Windows ou Unix. Evite células que comecem com =, +, - ou @.
3. Execute `npm run dados:validar` e `npm test`. Confira `git diff -- dados` e registre as correções em um commit. Revise a precisão dos trechos, a esfera de competência e o andamento de cada ação antes de incorporar a mudança à branch principal.
4. Envie a alteração por [pull request](https://github.com/lucasa/gov-git/compare) para a branch main de [lucasa/gov-git](https://github.com/lucasa/gov-git). Consulte o [guia de agentes](https://lean-gov.etnodesenvolvimento.chatgpt.site/agentes) e o [modelo do PR](https://github.com/lucasa/gov-git/blob/main/.github/PULL_REQUEST_TEMPLATE.md). Após revisão e integração, o portal valida os dez CSVs e troca a edição em conjunto.
5. Confira [o manifesto da edição](https://lean-gov.etnodesenvolvimento.chatgpt.site/dados/manifesto.json). Ele traz o commit e o SHA-256 de cada arquivo. O campo `repository` só aparece quando o GitHub tiver fornecido a edição. Um commit nulo indica uma compilação local sem revisão identificável. O litepaper é uma publicação datada.

## Critério federal e fontes

O esquema 3 exige `esfera` igual a `federal`, `instrumento` com indicação da competência da União e `natureza` em cada épico, trabalho e tarefa. Use `plano` para programas presidenciais, `proposicao` para matérias do Congresso, `norma` para base legal, `obrigacao` para cumprimento ainda a apurar, `controle` para fiscalização, `ato` para evento registrado, `programa` para iniciativa federal e `parceria` para cooperação com a União. Uma atividade local só entra quando o objeto acompanhado é o ato federal correspondente.

Compare o trecho com o original e guarde o identificador da matéria, artigo ou página. Uma proposta ou um pedido de audiência não comprova execução. A data do último registro é o limite temporal daquela afirmação. Quando a fonte é um espelho ou relato, sinalize isso e procure o ato original antes de atualizar a etapa. Vínculos temáticos podem incluir medidas alternativas. Explique a relação em contexto. Para normas cuja autoria legislativa não foi apurada, o campo autor remete à base legal, sem atribuição individual.

A revisão de dezembro de 2026 consultou cópias de [legislação federal](https://github.com/lexifina/brazil-law/tree/3e6d7e16ec6597abe87317bcda7c0cb1d3b9b572), [dados da Câmara de 2025](https://github.com/yukioyama-code/t2bdcd/tree/219883141e2f25dae05e37bbd5a5ae29a1684fb1) e [dados de 2026](https://github.com/onivasnet/PAD-UNB/tree/be6d025643dc367fd985df9da3bf3a2b0dcd5f04). Consulte a íntegra dos atos oficiais nos links de cada registro. As cópias refletem as datas de extração de cada fonte.

## Importar uma edição de outra fonte

A importação substitui o conjunto completo dos dez CSVs no repositório local do Site. Guarde primeiro as mudanças em curso. A ferramenta confere todos os arquivos antes da cópia e recusa a sobreposição de alterações locais nos CSVs. O guia e o manifesto de uma pasta externa são ignorados.

Para trabalhar com uma pasta, extraia o ZIP, edite os arquivos e use o caminho da pasta descompactada.

```sh
npm run dados:validar -- /caminho/para/planilhas
npm run dados:importar -- /caminho/para/planilhas
```

Para importar de outro repositório Git já clonado, indique a pasta dos CSVs no clone e uma revisão. Este exemplo lê a versão registrada em HEAD, inclusive se houver rascunhos na origem. Para reproduzir outra edição, substitua HEAD pelo código completo de um commit ou por uma tag.

```sh
npm run dados:validar -- /caminho/do/clone/dados HEAD
npm run dados:importar -- /caminho/do/clone/dados HEAD
git diff -- dados
npm test
```

O comando mostra o código completo da revisão de origem. Registre-o na mensagem do commit para manter a rastreabilidade. A importação é local até a publicação da revisão.

## Arquivos e vínculos

- **temas.csv** contém ID, título, rótulo curto e símbolo. Um tema novo usa o estilo visual padrão até ganhar arte própria.
- **autores.csv** liga o ID estável ao nome, à sigla curta opcional e aos retratos disponíveis. Tipos aceitos são program, mandate, leadership, movement, organization, union, government e collaboration. Separe múltiplos retratos com | ou deixe a célula vazia.
- **partidos.csv** contém a sigla e o campo político. Use esquerda, direita ou vazio para não classificado.
- **epicos.csv** inclui objetivo, impacto, caminho, indicador, pergunta de apuração, onde pesquisar e o respectivo link. O tema da capa é opcional e precisa fazer parte dos temas indicados.
- **trabalhos.csv** aponta em pai_id para um épico ou um trabalho marcado como plano. Use plano igual a sim ou nao. Assim, o Plano Brasileiro de IA pode reunir políticas próprias.
- **tarefas.csv** aponta em pai_id para um trabalho ou plano. Pai e filho precisam compartilhar pelo menos um tema.
- **registros.csv** guarda o último andamento por item_id, com data, descrição, link e próxima verificação opcional. Decisões de aprovação, rejeição e cancelamento exigem um registro datado.
- **evidencias.csv** reúne quantos atos forem necessários por epico_id. Identifique situação, ator, alcance, referência, trecho e próximo passo. Diferencie antecedentes, compromisso e execução.
- **interessados.csv** identifica nome, área, atividade, papel e exige referência pública, URL e dimensão. Use `participacao`, `execucao`, `controle`, `publico`, `deliberacao`, `regulacao`, `financiamento` ou `pesquisa` na coluna dimensao. A coluna item_id vincula a pessoa ou entidade ao ato específico e exige um trecho. Uma menção não implica apoio.
- **materiais.csv** indica tema ou epico na coluna destino e o respectivo ID em destino_id. Use Leitura ou Vídeo. Para épicos, informe url_referencia e uma posição entre tese, antitese, sintese e contexto. Os links das fontes das ações também alimentam as bibliotecas automaticamente.

## Regras editoriais

Use um ID único e permanente por ação, com letras minúsculas sem acento, números e hífens. Não recicle IDs. Eles preservam URLs, vínculos e participação. Para corrigir um título, mantenha o ID anterior. A ordem é numérica e opcional. Novos itens sem ordem entram no fim. Em temas, use IDs separados por |. Datas seguem AAAA-MM-DD.

Cada ação deve ter autor_id, fonte, URL pública e trecho literal. Use tipo_fonte igual a protocoladas, divulgadas ou reportadas. Etapas válidas são backlog, proposto, tramitando, cancelado, rejeitado e aprovado. A validação automática confere a estrutura. A revisão humana confirma se autoria, trecho e etapa são sustentados pela fonte.

## Correção e reversão

Para retirar um item, revise seus filhos, registros, evidências, interessados e materiais. Retire ou redirecione essas referências no mesmo commit. A importação mantém os dados de participação separados. Votos de biblioteca acompanham a combinação de biblioteca e URL. Uma nova URL não herda votos de outra. Para recuperar uma edição, restaure os dez CSVs do commit desejado, valide, gere e publique a nova revisão. A reversão editorial preserva alterações de participação posteriores.
