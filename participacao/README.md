# Portal estático e participação

O Git é a fonte do conteúdo publicado. A edição segue o modelo de revisão por branch do TinaCMS e usa os CSVs nativos do projeto. O editor é próprio. Uma pessoa pode consultar o portal completo sem conta, banco de dados ou serviço de aplicação.

## Publicar somente arquivos

Com Node.js 24, execute os comandos abaixo na raiz do projeto.

```sh
npm ci --ignore-scripts
npm run test:static
python3 -m http.server 5173 --bind 127.0.0.1 --directory dist/static
```

Abra [o quadro](http://127.0.0.1:5173/), [o editor](http://127.0.0.1:5173/editor/) ou [o índice de fichas sem JavaScript](http://127.0.0.1:5173/pauta/). Use HTTP local ou HTTPS. O navegador carrega JSON e o editor confere os hashes com Web Crypto.

O comando `npm run build:static` recria apenas `dist/static/`. Hospede o conteúdo dessa pasta. Os dez CSVs validados alimentam o quadro, a biblioteca, as páginas HTML, o JSON, o manifesto e o ZIP. A página de agentes, a fila de apuração, os créditos autorizados, o litepaper, as imagens e as fontes fazem parte do pacote. Defina `SITE_URL` com o endereço público para gerar links absolutos de agentes. Sem essa variável, o gerador usa links relativos.

O fluxo [Portal estático](../.github/workflows/estatico.yml) testa a edição em PRs e na main. Ele guarda o pacote em **Actions → Portal estático → Artifacts** por 14 dias. Para publicar em Pages, selecione GitHub Actions como origem em **Settings → Pages**, configure `GOV_GIT_URL` se usar um domínio próprio e defina a variável `GOV_GIT_PAGES=true`. Execute o fluxo na main. A publicação está desligada por padrão. Para voltar a uma edição, reverta por PR os arquivos da mudança e gere outra versão.

O fluxo do Sites permanece habilitado durante a transição. Depois de conferir a edição estática, migração dos dados privados e permissões, a manutenção pode definir `GOV_GIT_SITES=false`. Isso desativa o envio ao D1 e a compilação do Worker naquele fluxo. O banco existente continua intacto. Não copie suas tabelas privadas para a pasta pública.

## Propor mudanças pelo navegador

1. Na ficha, abra **Propor edição**. No editor, escolha um arquivo e uma linha ou use **Nova linha**.
2. Confira a prévia e as alterações campo a campo. A validação usa o mesmo esquema de dados da compilação. O editor trata uma linha por vez e preserva as outras.
3. Copie ou baixe o CSV validado. Confira no GitHub se a base continua atual. Se tiver mudado, reaplique a alteração na edição nova para evitar sobrepor o trabalho de outra pessoa.
4. No editor do GitHub, use uma branch nova no seu fork e abra o PR com o [modelo do projeto](../.github/PULL_REQUEST_TEMPLATE.md). Para alterações que dependem de vários arquivos ao mesmo tempo, use a edição local descrita no [guia dos CSVs](../dados/LEIA-ME.md).
5. A curadoria confere escopo federal, autoria, estágio e evidências. A integração dispara outra compilação.

O portal não solicita um token do GitHub. A escolha de crédito público em `contribuidores.json` é independente da participação.

## Rascunhos, votos e sugestões

O navegador mantém alterações ainda não enviadas em armazenamento local. Elas podem ser vistas por quem usa o mesmo perfil do navegador. É possível descartá-las em **Participar**. A consulta do acervo, o editor e os rascunhos funcionam com `participation: false` em [portal.json](../portal.json). Nessa configuração, não há login, publicação de rascunhos ou envio de e-mail. A sugestão é manual. Os campos `threshold` e `quorum` controlam por PR o limite percentual estrito e o mínimo de votos das bibliotecas.

Quando o serviço opcional está ativo, a pessoa revisa o lote e confirma o envio. Conteúdos com texto ou link exigem autorização expressa para publicação no GitHub. **O PR já é público antes da revisão.** O histórico pode permanecer acessível depois de uma recusa. Não envie dados sensíveis ou pessoais. Para conteúdo que exija moderação prévia à divulgação, mantenha o lote fora do GitHub até ter uma fila privada de moderação.

O servidor conserva uma escolha vigente por conta e por alvo. A sequência evita aplicar duas vezes o mesmo envio. Para atualizar ou retirar um voto, envie uma alteração nova. Votos em materiais usam a biblioteca e a URL normalizada como chave. Alterar o título ou a ordem dos CSVs preserva a votação. Prioridades e ajustes usam o ID da ação. Convites usam o ID da publicação. Ao retirar um item do acervo, trate os totais relacionados na mesma revisão.

O [arquivo público](./publico.json) recebe apenas totais e textos autorizados. O servidor não inclui o identificador da conta nesses registros. Isso não garante anonimato. Um texto pode identificar o autor e a diferença entre duas contagens pequenas pode revelar uma escolha. Avalie retenção, limiares mínimos para divulgar totais, moderação e proteção de dados antes de receber opiniões políticas reais.

As propostas da comunidade ficam separadas do acervo federal. Para promovê-las, a curadoria verifica a documentação e atualiza os CSVs por outro PR. Os comentários são exibidos na Thread, os convites na sua aba e as leituras na votação. O percentual de aprovação deve superar o limite configurado.

## Serviço opcional de participação

O serviço em [server/start.mjs](../server/start.mjs) é uma prova de conceito com um único processo escritor. Usa um arquivo privado e troca de arquivo por renomeação. Não requer CRDT. O processo carrega a edição ao iniciar. Atualize o checkout e reinicie o serviço quando mudar o acervo ou o conjunto de publicações aprovadas. Ele lê o arquivo privado inteiro e o regrava a cada envio. Para mais de um processo ou alto volume, migre essa parte para armazenamento transacional.

- Configure um gateway de autenticação no mesmo domínio, diante dos arquivos e da rota `/participar-api/`. O Pages sozinho só hospeda conteúdo estático. Para oferecer login no mesmo domínio, use um proxy reverso ou uma hospedagem com roteamento equivalente.
- O gateway é responsável pela autenticação, validação do emissor, assinatura, audiência, validade da sessão e proteção dos cookies. Use um provedor de identidade com os conectores necessários. Facebook, GitHub, X, Matrix e Fediverso podem exigir adaptadores diferentes. Nenhuma credencial desses serviços está incluída. Vincule provedores à mesma conta no gateway se quiser evitar que múltiplos logins da mesma pessoa contem separadamente.
- O processo Node escuta apenas em um socket Unix privado. **Descarte sempre os cabeçalhos de identidade vindos do cliente**. O proxy deve criar `X-Gov-Issuer` e `X-Gov-Subject` exclusivamente a partir da identidade validada. Use o par estável de emissor e sujeito, sem nome, e-mail ou token social. Apenas o gateway confiável deve alcançar o socket. Para a sessão ausente devolva HTTP 401. Reserve `/oauth2/start` e `/oauth2/sign_out` para o gateway.
- No host privado, defina `GOV_STATE_DIR` como caminho absoluto de um diretório persistente com permissão 0700, fora do repositório e da raiz HTTP. Defina `GOV_ORIGIN` como origem HTTPS exata, sem caminho. Use segredos aleatórios independentes de pelo menos 32 caracteres para `GOV_HMAC_SECRET` e `GOV_EXPORT_TOKEN`. Preserve a chave HMAC nos backups privados. Sua troca exige migrar as identidades. Inicie `npm run start:participation`. O socket será `$GOV_STATE_DIR/intake.sock`.
- O processo deriva uma chave privada por HMAC do emissor e do sujeito. Os envios usam `GET /participar-api/minha` e `POST /participar-api/envios`. Restrinja tamanho, frequência e tentativas no gateway. Proteja o arquivo privado, backups e logs. A exportação é separada em `GET /participar-api/exportar?after=N` com credencial Bearer própria.
- Só depois de testar o gateway e o fluxo de revisão altere `participation` para `true` e gere o site. O modo ativo requer implantação na raiz do domínio ou um proxy que preserve o prefixo de todas as rotas.

## Automação de lotes

O fluxo [Preparar lote de participação](../.github/workflows/lotes.yml) está desligado. Para ativá-lo, configure no GitHub as variáveis `GOV_EXPORT_URL` (URL HTTPS completa da rota de exportação), `GOV_RESPONSAVEL` (nome público autorizado) e `GOV_CONTA` (usuário do responsável sem arroba). Guarde em Actions Secrets `GOV_EXPORT_TOKEN` e `GOV_PR_TOKEN`. Este último deve ser de uma conta de automação com acesso limitado a conteúdos e PRs deste repositório. Use uma credencial capaz de disparar os checks de PR. Proteja a main e os workflows, mantenha a revisão humana obrigatória e só então ative `GOV_GIT_LOTES=true`.

O agendamento solicita uma execução a cada 15 minutos e pode sofrer atrasos. Sem mudanças não há PR. Se já houver um PR de lote aberto, a execução aguarda o ciclo seguinte. O serviço fornece os totais vigentes e até 100 publicações posteriores ao campo `cursor`. O fluxo valida o resultado e propõe uma alteração exclusiva de `participacao/publico.json` em uma branch nova. A integração é humana.

Para recusar parte de um lote, retire as entradas indesejadas de `records` na revisão e preserve o cursor. Fechar o PR inteiro sem integrá-lo deixa o cursor anterior, portanto o lote será proposto novamente. O reprocessamento não soma votos aos totais anteriores. Em caso de restauração, confira também a sequência da fila privada.
