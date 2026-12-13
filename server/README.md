# Login social e editor do Gov.git

A pessoa abre **Propor edição** na ficha ou acessa `/editor/`. Pode iniciar uma alteração antes de entrar. Ao clicar em **Entrar**, o portal guarda os campos na sessão da aba, redireciona para o provedor e recupera a edição na volta. A senha fica com a rede social.

**Salvar rascunho** guarda uma cópia privada no servidor. A conta pode recuperar até 20 fichas, retomar uma edição em outro dispositivo ou excluir um rascunho. Para encaminhar uma alteração, use **Revisar envio**, confira os campos e autorize a divulgação no Git. O servidor verifica novamente o CSV e os vínculos antes de aceitar.

A fila é separada dos rascunhos. O lote contém apenas a tabela, o índice da linha, o hash da base e os campos modificados. A automação monta um PR público com as alterações nos CSVs. Pessoas que enviam propostas pelo portal não precisam de permissão de escrita no repositório. Agentes continuam seguindo [AGENTS.md](../AGENTS.md).

## Configuração da manutenção

1. Use Node.js 24, instale com `npm ci --ignore-scripts` e execute `npm run test:static`. Atenda `dist/static/` na raiz de um domínio HTTPS. Encaminhe `/participar-api/` ao socket privado do serviço no mesmo domínio, sem cache, preservando `Origin` e cookies. A hospedagem isolada no GitHub Pages não atende as rotas da API.
2. Prepare o diretório privado e os segredos do [serviço de participação](../participacao/README.md). Defina `GOV_ORIGIN` como a origem pública exata, por exemplo `https://portal.example.org`. Use o modo `GOV_AUTH_MODE=social` e escolha um ou ambos os provedores abaixo.
3. Configure as credenciais apenas no ambiente privado do processo Node. Não inclua segredos no Git, em `portal.json`, nos artefatos do Pages ou nos logs do proxy. Desative o registro de cookies, corpos e parâmetros de retorno de login. Limite requisições e bloqueie incorporação em frames no proxy.
4. Execute `npm run start:participation`. Confirme que `GET /participar-api/sessao` responde com `authenticated: false` e os provedores disponíveis. Teste o retorno de login no ambiente de homologação. Ative `participation` em [portal.json](../portal.json) na edição que utilizará o serviço.
5. Siga a [configuração dos lotes](../participacao/README.md#automação-de-lotes) para integrar o GitHub Actions. O login de cada pessoa é independente da credencial da automação que abre PRs.

### GitHub direto

Registre uma OAuth App no GitHub. Use o endereço do portal como página inicial e `https://portal.example.org/participar-api/retorno/github` como callback, adaptando o domínio. Defina `GOV_GITHUB_CLIENT_ID` e `GOV_GITHUB_CLIENT_SECRET`. O fluxo consulta o ID numérico por meio de `/user`. Não solicita escopo de repositório nem acesso ao e-mail.

### Redes sociais por OpenID Connect

Use um provedor que conecte as redes desejadas, com cliente web confidencial, autorização por código, PKCE S256, autenticação do cliente por HTTP Basic e descoberta OIDC via HTTPS.

| Variável do servidor | Conteúdo |
| --- | --- |
| `GOV_OIDC_ISSUER` | URL HTTPS do emissor |
| `GOV_OIDC_CLIENT_ID` | Identificador do cliente |
| `GOV_OIDC_CLIENT_SECRET` | Segredo do cliente |
| `GOV_OIDC_ALIASES` | Opcional. Mapa de atalhos para provedores compatíveis com `kc_idp_hint` |

Registre `https://portal.example.org/participar-api/retorno/oidc`. Com Keycloak, um exemplo de atalhos é `{"matrix":"matrix","fediverso":"mastodon","facebook":"facebook","x":"twitter"}`. Use apenas conectores que estejam operantes. Cadastre também o retorno exato de cada atalho, como `/participar-api/retorno/matrix`. O atalho `github` fica disponível quando o login direto pelo GitHub está desabilitado. O botão genérico abre o seletor do provedor.

O botão apenas indica a tela inicial de login. A identidade é definida pelo emissor e pelo sujeito verificados. Redes como Matrix e Fediverso podem precisar de um adaptador. Para contar contas vinculadas como uma só, configure a vinculação no provedor e use o mesmo emissor e sujeito. Contas de provedores distintos não são automaticamente a mesma pessoa.

### Gateway já existente

Em instalações com autenticação externa, defina explicitamente `GOV_AUTH_MODE=proxy` e deixe desconfiguradas as credenciais sociais do Node. Bloqueie cabeçalhos de identidade vindos do navegador. O proxy autenticado é o único autorizado a preencher `X-Gov-Issuer` e `X-Gov-Subject`. As rotas `/oauth2/start` e `/oauth2/sign_out` ficam a cargo do gateway. O modo social ignora esses cabeçalhos.

## Segurança, privacidade e revisão

- No modo social, a tentativa de login vale dez minutos e só pode ser consumida uma vez. A sessão usa cookie seguro, HttpOnly e SameSite=Lax por até oito horas. O processo mantém as sessões em memória. Uma reinicialização exige novo login, sem apagar os rascunhos privados. **Sair** encerra a sessão local, e a conta da rede pode continuar aberta no provedor.
- O servidor descarta os tokens sociais após validar a identidade. O arquivo privado usa uma chave derivada por HMAC. Restrinja também o acesso administrativo ao disco e aos backups. Rascunhos não são criptografados individualmente.
- O envio explícito para revisão autoriza um **PR público antes da aprovação**. Remova dados pessoais. Os totais publicados não contêm os identificadores de conta. A alteração entra no portal somente após a revisão e a publicação da edição.
- Se a base mudou ou houver propostas incompatíveis para a mesma linha, o PR separa essas alterações em [pendentes.json](../participacao/pendentes.json). A curadoria confere a fonte, aplica ou recusa a mudança e remove a pendência resolvida. O arquivo não entra na pasta do site público. Ele continua visível no Git público.
- O serviço é uma prova de conceito de processo único. A fila, as contas e os rascunhos compartilham um arquivo fora do repositório. Antes de abrir ao público, estabeleça limites de uso, retenção, restauração, moderação e tratamento de dados pessoais.
