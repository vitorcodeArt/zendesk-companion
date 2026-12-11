# Zendesk Companion

App Next.js para acompanhar views, tickets, SLA, aderência, score e notas da Zendesk.

## Setup

```bash
cp .env.example .env        # preencha DATABASE_URL, ENCRYPTION_KEY, AUTH_SECRET e um provedor de login
npm install                 # roda "prisma generate" (postinstall)
npx prisma migrate dev
npm run dev
```

> **Histórico de migrations recriado.** Antes do primeiro deploy as 5 migrations de desenvolvimento
> foram unificadas numa só (`prisma/migrations/20261205000000_init`), porque ainda não existia banco
> de produção. Se você já tinha um banco local da versão antiga, recrie-o: `npx prisma migrate reset`
> (apaga os dados locais). Daqui em diante, nunca edite migrations já aplicadas: crie novas.

`ENCRYPTION_KEY` (AES-256-GCM, 32 bytes em base64): `openssl rand -base64 32`.
Tokens ficam sempre criptografados no banco e nunca são enviados ao browser nem logados.

Scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:local` (só `next build`, sem
migrations). `npm run build` roda `prisma migrate deploy && next build` e exige banco acessível
(é o comando da Vercel).

Em produção o app valida as variáveis no boot (`src/lib/env.ts`) e falha com a lista do que falta.

## Fluxo de entrada

`/login` (Google, GitHub ou Microsoft, conforme as credenciais no `.env`) → `/connect` passo 1 (conectar a instância Zendesk) → passo 2 "É você?"
(confirma os dados de `users/me`) → `/`. O `src/proxy.ts` redireciona para `/login` sem sessão e para
`/connect` sem conexão confirmada (`confirmedAt`). "Não sou eu" apaga a conexão recém-criada.

## Painel (/)

Consome `GET /api/dashboard?c=<conexão>&v=<view>` com TanStack Query (refetch a cada 2 min com a aba
visível). Estado na URL: `?c` instância, `?v` view, `?f=breached|risk|stale|waiting`, `?t=conexão:ticket`.
Sem views acompanhadas, o painel oferece "Importar visualizações" (views ativas da Zendesk).

Regras de cálculo (`src/lib/dashboard/derive.ts`, com testes):
- **SLA:** menor `breach_at` entre as métricas ativas (`include=slas`). Estourado: já passou; em risco: < 2h; pausado: só há métricas pausadas.
- **Aderência:** dias desde `updated_at` (success < 2, warning ≥ 2, danger ≥ 4).
- **Cliente aguardando:** aproximação — status `new` ou `open`.
- **Score (0–100):** prioridade (até 30) + SLA (até 40) + dias sem atualizar (até 30).

## PWA, acessibilidade e configurações

- **PWA:** `src/app/manifest.ts` (theme/background `#191919`, ícones 192/512 e maskable em `public/icons`) e `<meta name="theme-color">` sincronizado com o tema. Não há service worker: o navegador oferece "instalar", mas não há modo offline.
- **Teclado:** na lista, ↑/↓/Home/End mudam a seleção e Enter abre o ticket. Foco visível em tudo; `prefers-reduced-motion` desliga transições.
- **/settings:** conexões, views (cadastrar por ID, importar, definir padrão), regras de aderência (`warnDays`, `criticalDays`, dias úteis) e tema. As regras valem para badges, KPI "sem atualizar", score e ordenação.
- A aba mostra `(N) Companion` quando há SLA estourado.

## Claude (fluxo manual, sem API)

O painel da direita não chama nenhuma API de IA, então não há custo extra: usa a sua assinatura do claude.ai.
1. **Copie o contexto:** "Rascunhar resposta", "Resumir histórico" ou "Próximo passo" copiam um prompt com instrução + ticket, SLA, aderência, suas notas e os últimos 10 comentários (inclui notas internas).
2. **Cole no claude.ai**, e traga a resposta de volta para o campo "Resumo" ou "Rascunho de resposta pública" (editável).
3. **Aprovar e enviar:** pede confirmação e publica um comentário **público** no ticket (`PUT /api/v2/tickets/{id}`). Exige permissão de escrita: funciona com e-mail + API token (permissões do agente); conexões OAuth pedem só `read` e recebem 403.

Os textos colados ficam só na memória do navegador (somem ao recarregar). O montador do prompt está em `src/lib/claude/prompt.ts` e o envio em `src/lib/tickets/actions.ts`.

## Métodos de autenticação na Zendesk

Cada conexão (usuário + subdomínio) usa um dos métodos. Dashboard, SLA, aderência, score e notas
funcionam igual nos dois.

| | OAuth | E-mail + API token |
|---|---|---|
| Quando usar | Você é admin ou tem um OAuth client registrado na instância | Você não é admin e um admin pode gerar um token de API |
| Pré-requisito | `ZENDESK_CLIENT_ID` e `ZENDESK_CLIENT_SECRET` no `.env` (opcionais se só usar API token) | Token gerado em Admin Center > Apps e integrações > APIs > API da Zendesk |
| Header | `Bearer` com refresh automático | `Basic base64("email/token:TOKEN")` |
| Expiração | Renovada automaticamente | Sem refresh: em 401 a conexão vira "precisa reconectar" |
| Permissões | As do OAuth client/escopos | As do usuário dono do e-mail (agente: lê views, tickets, SLAs, métricas e comentários) |

### Conectar com API token

Em **/settings > Conectar instância > E-mail + API token**, informe subdomínio, e-mail e token.
O app valida em `GET /api/v2/users/me`, recusa `end-user` e e-mail divergente. Se já houver uma
conexão OAuth para o mesmo subdomínio, a UI pergunta se deseja substituir; ao substituir, views
acompanhadas, cache de tickets e notas são mantidos.

### Boas práticas

- **Rotacione o token periodicamente** (peça a um admin para gerar um novo e use "Atualizar token").
- Ao desconectar uma conexão por API token, só a credencial local é apagada: peça ao admin para
  **revogar o token na Zendesk** se ele não for mais usado.
- A área [Administração](#administração-admin) exige conexão de administração com
  `zendeskRole === "admin"`; para os demais o menu nem aparece.

## Instância de trabalho e clientes

Marque em **Configurações** (ou no painel do Claude) a instância onde você atende os clientes. Num ticket dela, a seção
**Cliente** do painel liga a organização à instância Zendesk daquele cliente (o app sugere pelo nome; você confirma).
Com o vínculo e a instância do cliente conectada como administração (papel admin), dá para buscar gatilhos,
automações, macros, views, campos e formulários dela, **pedir uma mudança ao Claude com o ticket anexado** e acompanhar
as propostas nascidas daquele ticket.

A instância de trabalho não ganha permissão sobre as outras: toda leitura e escrita usa a credencial da própria
instância do cliente, e mudanças continuam passando por proposta, aprovação e histórico. Ela também é a padrão do painel
e do `list_my_tickets`.

## Respostas no painel

O painel do Claude pode ser **ampliado** (histórico de um lado, Claude do outro). O editor de resposta tem negrito,
itálico, sublinhado, listas, citação, código, links e imagens (colar, arrastar ou botão; PNG, JPG, GIF ou WebP de até
4 MB, no máximo 10), e envia como **resposta pública** ou **nota interna**. Texto colado do Claude em Markdown vira
formatação. Antes de enviar há uma confirmação com a prévia.

As imagens ficam no navegador até a confirmação; só então sobem por `/api/tickets/{conexão}/{ticket}/uploads` e entram
no comentário (`html_body` + `uploads`). O servidor mantém apenas tags de formatação no HTML. Conexões OAuth são só
leitura: para responder use e-mail + API token.

## Sunshine Conversations (mensageria)

Em **Configurações → Conexões**, cada instância pode receber uma chave da Conversations API (App ID, Key ID e Secret,
gerados por um admin na Central de administração). A chave é testada antes de salvar e o Secret fica criptografado.
Base usada: `https://{subdomínio}.zendesk.com/sc/v2/apps/{app_id}`.

- **Administração → Sunshine:** integrações (canais, nomes e IDs, com cópia), switchboard e webhooks, e busca por
  conversa ou usuário.
- **Conector MCP:** `admin_list_channels` (escopo `admin:read`) devolve os canais; `get_ticket_context` traz a marca e o
  canal de origem do ticket e as marcas da instância (e as da instância do cliente vinculada).
- **Painel do ticket:** canais e conversas do solicitante, localizado pela identidade `messaging` dele na Zendesk.

**Somente leitura:** o app só faz GET (a chave em si pode permitir mais). Só uma lista fechada de campos chega à tela:
tokens de canais, segredos de webhooks e parâmetros sensíveis de URL ficam no servidor. Conversas não são guardadas.

## Conector MCP (Claude no claude.ai)

O app é um servidor MCP remoto: o Claude lê seus tickets, registra notas privadas e **salva rascunhos de resposta**.
Nenhuma tool publica na Zendesk; o envio ao cliente só acontece quando você aprova o rascunho no painel.
Com os escopos opcionais de administração, ele também lê a configuração e **propõe** mudanças.

- **URL do conector:** `{APP_URL}/api/mcp` (produção: `https://zendesk-companion.vercel.app/api/mcp`). O domínio vem sempre de `APP_URL`.
- **Transporte:** Streamable HTTP, stateless, com o `@modelcontextprotocol/sdk` oficial (transporte web-standard). O `mcp-handler` não foi usado: a versão atual exige o pacote v2 `@modelcontextprotocol/server`, que não é o SDK `@modelcontextprotocol/sdk`.
- **Autenticação:** OAuth 2.1 + PKCE (S256 obrigatório) + Dynamic Client Registration (RFC 7591), com o próprio app como authorization server.

| Endpoint | Função |
|---|---|
| `GET /.well-known/oauth-protected-resource` | metadados do recurso (RFC 9728) |
| `GET /.well-known/oauth-authorization-server` | metadados do servidor de autorização (RFC 8414) |
| `POST /api/oauth/register` | DCR; só aceita `redirect_uri` de `https://claude.ai/api/mcp/auth_callback` e `https://claude.com/api/mcp/auth_callback` (em `development`, também `http://localhost:*`) |
| `GET /api/oauth/authorize` | exige sessão (senão `/login` e volta), valida `client_id`, `redirect_uri`, `state`, PKCE e `resource` (RFC 8707), e abre a tela de consentimento |
| `POST /api/oauth/token` | `authorization_code` (uso único, 60 s) e `refresh_token` (com rotação). Access token opaco de 32 bytes, 1 h; refresh 30 dias |
| `/api/mcp` | sem token válido responde `401` + `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"` |

Segurança: só o SHA-256 de codes e tokens vai para o banco; reusar um refresh token já rotacionado revoga toda a autorização;
só e-mails em `MCP_ALLOWED_EMAILS` podem autorizar (e usar tokens já emitidos); cada tool age só nas conexões do dono do token.
O proxy (`proxy.ts`) não redireciona `/api/mcp`, `/api/oauth/*`, `/oauth/*` nem `/.well-known/*` para `/login`.

### Tools e prompt

| Tool | Escopo | O que faz |
|---|---|---|
| `list_connections` | `tickets:read` | instâncias conectadas (subdomínio, método, padrão) |
| `list_my_tickets` | `tickets:read` | tickets da view por score; filtros `all`/`breached`/`risk`/`stale`/`waiting` |
| `search_tickets` | `tickets:read` | busca por palavras-chave (sintaxe da Zendesk), com datas, duração e quem atendeu (humano, IA, IA → humano) |
| `get_ticket_context` | `tickets:read` | ticket, SLA, aderência, notas e últimos comentários (mesmo contexto do botão "copiar") |
| `add_note` | `notes:write` | cria uma nota privada (só no nosso banco, nunca na Zendesk) |
| `save_draft_reply` | `drafts:write` | salva um rascunho `PENDING`; **não envia nada ao cliente** |

#### Administração (opcional)

| Escopo | Concede |
|---|---|
| `admin:read` | ler a configuração das conexões de administração |
| `admin:propose` | registrar propostas de mudança (inclui `admin:read`) |

Eles **nunca** são concedidos por padrão: a tela de consentimento mostra duas caixas desmarcadas (só para quem tem
conexão de administração com papel `admin`), e pedir o escopo no `authorize` não basta. Quem já tinha autorizado o
conector precisa reconectar para obtê-los. As tools só aparecem para tokens com o escopo.

| Tool | Escopo | O que faz |
|---|---|---|
| `admin_list_instances` | `admin:read` | conexões de administração |
| `admin_list` | `admin:read` | lista resumida (id, título, ativo) de qualquer recurso, com busca |
| `admin_get` | `admin:read` | item em JSON, sem segredos, e a regra descrita em português |
| `admin_audit` | `admin:read` | `conflicts`, `broken_references`, `unused_macros`, `unused_fields`, `empty_views` |
| `admin_propose_change` | `admin:propose` | cria uma proposta `PENDING`; **não altera a Zendesk** |

**Fluxo de propostas**

1. O Claude lê o item e chama `admin_propose_change` com `resource`, `action` (`create`/`update`/`delete`), `id`,
   `payload` e `reason`. O app guarda o estado atual e o proposto. Payloads com senhas ou segredos são recusados.
2. A proposta aparece em **Administração → Propostas do Claude**, com o motivo e o diff.
3. **Aplicar** abre a mesma confirmação das edições manuais (exclusões exigem o subdomínio) e grava no Histórico,
   de onde pode ser desfeita. Se o item mudou depois da proposta, a aplicação é recusada. **Rejeitar** só arquiva.

**Sem o conector:** na área admin, o botão **Pedir ao Claude** (na lista e dentro de cada item, exceto Usuários)
monta um texto com o seu pedido, o item, a regra em português, os nomes de grupos e campos e, se você informar, o
contexto de um **ticket relacionado**. Copie para o claude.ai e cole a resposta de volta: o bloco JSON vira a mesma
proposta, com o link do ticket. Segredos são mascarados e membros de grupos e organizações não entram no texto.

Há um limite de 50 propostas pendentes por instância. Os dados lidos (inclusive de usuários, em `admin_list` e
`admin_get`) vão para a conversa no Claude: só marque o acesso se isso for aceitável para a instância.

Com mais de uma instância conectada, `search_tickets`, `get_ticket_context`, `add_note` e `save_draft_reply` exigem
`connection` (números de ticket se repetem entre instâncias). O texto copiado no painel também diz de qual instância é o ticket.

Prompt `responder_ticket` (args `ticketId` e `connection` opcional): lê o contexto, propõe a resposta e salva com `save_draft_reply`.

No app: o painel do Claude mostra **Rascunhos do Claude** do ticket selecionado (editar, "Aprovar e enviar" com confirmação, "Descartar") e a lista
exibe um selo com a contagem de pendentes (atualiza junto com o polling). Em **/settings → Claude (MCP)** ficam a URL, o passo a passo e as
autorizações ativas, com "Revogar".

### Busca de tickets (`search_tickets`)

Parâmetros: `query` (aspas e operadores como `status:`, `tags:`, `created>`), `sortBy` (`created_at`/`updated_at`),
`sortOrder`, `limit` (1–200), `cursor` e `classify`. O corpo dos comentários nunca é devolvido. A Zendesk entrega no
máximo 1.000 resultados por busca (`truncated: true`); para ir além, divida por intervalos de `created`.

**Quem atendeu** (`supportType`): `humano`, `ia`, `ia_depois_humano` ou `sem_resposta`. O campo `support_type` do
ticket na Zendesk tem prioridade: `ai_agent` é sempre `ia`; `agent`, na mensageria, indica que um humano participou.
Tickets só de IA podem não aparecer numa busca comum; use `support_type:ai_agent` na query.

No restante vale a leitura dos comentários públicos. É IA o autor que está na lista configurada, tem a tag de usuário `bot`/`ai_agent`, vem por um canal de
bot ou é o sistema falando na mensageria; um ticket com tag `bot_…` também conta. Agentes e admins que não são bot são
humanos; gatilhos e automações não contam.

A Zendesk não informa se um usuário é bot. Para bots que o `support_type` não cobre (de terceiros ou fora da
mensageria), liste-os na variável opcional `AI_SUPPORT_CONFIG` (ids ou nomes); sem isso, um bot que usa um usuário de
agente aparece como humano.

```json
{ "*": { "tagPrefixes": ["bot_"] }, "minhaempresa": { "users": ["123456789", "Assistente Virtual"] } }
```

### Conectar no claude.ai

Configurações → Conectores → Adicionar → Custom → cole a URL do conector → Conectar → confira as permissões → Permitir.

### Teste manual com o MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Transport Type: **Streamable HTTP**; URL: `https://zendesk-companion.vercel.app/api/mcp` (local: `http://localhost:3000/api/mcp`).
2. Em *Authentication* use o fluxo OAuth (Quick/Guided OAuth Flow). Em `development` o DCR aceita o callback `http://localhost:*` do Inspector;
   em produção o DCR só aceita os callbacks do Claude, então teste a produção pelo claude.ai ou com um token obtido localmente.
3. *Connect* → aba **Tools** → `list_connections`, `list_my_tickets`, `get_ticket_context`…; aba **Prompts** → `responder_ticket`.
4. Sem token (`curl -i -X POST https://zendesk-companion.vercel.app/api/mcp`) a resposta deve ser `401` com o header `WWW-Authenticate`.

Variáveis: `APP_URL` (obrigatória em produção, https) e `MCP_ALLOWED_EMAILS` (obrigatória em produção). As tabelas novas (`McpClient`, `McpAuthCode`,
`McpToken`, `TicketDraft`) entram pela migration `20261206000000_mcp_oauth_drafts`, aplicada no build pelo `prisma migrate deploy`
(como `20261208000000_account_snapshots_proposals`, das tabelas de backups e propostas).

## Administração (/admin)

Área para operar manualmente instâncias em que você é **admin**, com o que se faz no Admin Center.

### Habilitar

1. Em `/connect` ou `/settings`, conecte a instância marcando **Conexão de administração** (OAuth ou e-mail + API token).
   Conexões OAuth marcadas pedem o escopo `read write`; as demais continuam só com `read`.
2. Opcional (OAuth): informe **Client ID / Secret** próprios daquela conexão (o secret é guardado com AES-256-GCM).
   Sem eles, valem `ZENDESK_CLIENT_ID` / `ZENDESK_CLIENT_SECRET`. O redirect URL do client é o mesmo
   (`<APP_URL>/api/zendesk/oauth/callback`).
3. O link **Administração** aparece no menu do usuário só quando a conexão é de administração e o papel é `admin`.
   O papel é revalidado em `/api/v2/users/me` (cache de 10 min); agentes recebem 403.

**Escopos mais restritivos.** A Zendesk também aceita escopos por recurso, como
`triggers:read triggers:write automations:read automations:write macros:read macros:write`. O app pede `read write`
porque a área cobre muitos recursos e nem todos têm escopo próprio. Para restringir, ajuste `oauthScope` em
`src/lib/zendesk/oauth.ts` (mantendo `read`, usado pelo painel e pela checagem de papel) e reconecte.

### O que há

- **Visão geral:** contagens, recursos ativos da conta, últimas 10 alterações e atalho para o Admin Center.
- **Listas por recurso:** busca, filtros, colunas, exportar JSON; criar, editar (abas Formulário e JSON), clonar
  (inativo quando o recurso permite), ativar/desativar, excluir e reordenar. Toda escrita mostra o diff antes;
  as destrutivas exigem digitar o subdomínio.
- **Regras:** construtor visual de condições e ações alimentado pelos endpoints `definitions` (o que ele não conhece
  vira JSON editável, sem perder dados), regra descrita em português e busca dentro de condições/ações.
  - *Gatilhos:* por categoria, com CRUD de categorias, mover e reordenar (`trigger_categories/jobs`).
  - *Automações:* validação das regras de tempo antes de salvar (não há `definitions` próprio: derivado de gatilhos).
  - *Macros:* categorias por `::`, restrição, uso em 7/30 dias (conforme o plano) e prévia num ticket, sem aplicar.
  - *Visualizações:* colunas, agrupamento, restrição, contagem de tickets e prévia antes de salvar.
  - *SLAs* (de conta e de grupo): filtro e metas por prioridade, em horas úteis ou corridas.
  - *Horários:* fuso, intervalos por dia e feriados.
- **Tickets:**
  - *Campos:* por tipo, opções com tag (renomear, reordenar, importar/exportar CSV) e permissões do cliente. Antes de
    desativar ou excluir, mostra em quais formulários, gatilhos, automações, macros e views o campo é usado.
  - *Formulários:* ordem dos campos por arrastar, condições para agentes e clientes, marcas, clonar e reordenar.
  - *Status personalizados:* por categoria, com rótulos de agente e de cliente.
  - *Tags:* as mais usadas e inclusão/remoção em lote a partir de uma busca de tickets, com prévia.
- **Pessoas:**
  - *Usuários:* busca e filtro por papel na Zendesk; identidades (somente leitura), papel, função, grupos,
    organizações, campos, suspender/reativar e criação em lote por CSV. Senhas nunca são exibidas nem alteradas.
  - *Grupos e organizações:* membros, padrão, domínios, tags e campos. *Campos de usuário/organização:* mesmo editor
    dos campos de ticket. *Funções:* permissões e clonagem; recusas do plano são exibidas com o motivo.
- Lotes e mudanças de vínculos terminam com um resumo de sucesso/falha por item.
- **Conta:**
  - *Marcas:* nome, subdomínio do Help Center, assinatura e ativo (sem criar nem excluir).
  - *Endereços de suporte:* status de encaminhamento, SPF e domínio; criar, editar e excluir.
  - *Conteúdo dinâmico:* itens e variantes por idioma, placeholder `{{dc.nome}}` copiável e onde ele é usado em
    macros, gatilhos e automações.
  - *Webhooks:* detalhe, ativar/desativar, testar (chamada real, confirmada e registrada) e invocações dos últimos
    7 dias. Credenciais, cabeçalhos e segredos nunca saem do servidor sem máscara.
  - *Auditoria:* log da Zendesk (plano Enterprise) filtrado por ator, tipo de origem e período, ao lado do Histórico.
- **Backup:** "Exportar configuração" na visão geral baixa um JSON (regras, categorias, SLAs, horários, campos,
  formulários, status, grupos e conteúdo dinâmico; sem usuários e sem segredos), guarda uma cópia (`AdminSnapshot`)
  e compara dois backups por recurso. É uma cópia para consulta: não há restauração automática.
- **Somente leitura:** Auditoria e a lista de Tags.
- **Histórico:** cada escrita (inclusive as que falharam) guarda o antes e o depois, sem tokens e com campos
  sensíveis ocultados. **Desfazer** reaplica o estado anterior, recria o excluído (com **ID novo**), exclui o criado
  ou restaura a ordem. Operações em lote não são desfeitas.

### Filas do encaminhamento omnichannel

**Regras → Filas (omnichannel)** mostra as filas ativas na ordem de avaliação, com condições, prioridade, grupos
principais e secundários (e as subfilas por porcentagem). Dá para criar, editar,
excluir e reordenar, com confirmação e histórico. O Claude lê a estrutura com `admin_list` (`resource=queues`) e
pode propor filas, que você aplica em **Propostas do Claude**. As filas entram no backup.

### Testar gatilhos e automações

O botão **Testar** (no editor da regra e nas propostas pendentes) tem dois modos:

- **Simulação** (gatilhos e automações): avalia as condições num cenário digitado ou copiado de um ticket e mostra a
  conversa que resultaria. Não grava nada. É uma aproximação: o que não dá para decidir aparece como “?”.
- **Ao vivo** (só gatilhos, papel admin): o cenário é montado sozinho a partir das condições. Após a confirmação, cria
  uma cópia `[TESTE ZC]` restrita a uma tag única e um ticket em nome de `teste@example.com`, mostrando cada requisição
  e a conversa enquanto acontecem; no fim apaga a cópia e o ticket (o usuário de teste permanece). O original não muda.
  Os demais gatilhos ativos também rodam no ticket, então prefira uma sandbox. Pela API o ticket entra como
  “Web service” e o usuário atual é a sua conta: condições de outro canal ou que exigem o cliente como usuário atual
  saem da cópia (não são testadas), e a tela avisa.

### Proteções

- Toda rota `/api/admin/*` valida sessão, posse da conexão e papel admin.
- **Somente leitura por conexão** (em `/settings`) bloqueia qualquer escrita.
- Limite de 30 escritas por minuto por usuário.

### Limitações

- Testado com uma Zendesk simulada, ainda não com uma instância real. Comece por um sandbox.
- Cada lista traz até cerca de 500 itens; acima disso a reordenação é desativada. Lote: até 100 itens.
- SLA de grupo: a referência da Zendesk é contraditória sobre a unidade de `target`; o app grava em **segundos**
  (como nos exemplos). Confira a primeira política criada.
- Desfazer a exclusão de uma categoria ou agenda recria o item com ID novo.
- Tags em lote: até 1.000 tickets por busca (limite da Zendesk); tickets fechados aparecem como falha.
- CSV de usuários: até 500 linhas; sem a importação em massa habilitada na conta, até 50.
- Editor de membros: até 500 vínculos por item e 100 alterações por vez.
- A Zendesk limita contagens e prévias de visualizações a poucas chamadas por minuto.
- Webhooks: autenticação e cabeçalhos são definidos no Admin Center. Excluir um webhook com autenticação não pode
  ser desfeito.
- Backups de instâncias muito grandes podem passar do tempo (60 s) ou do tamanho de resposta da Vercel.
- As migrations são aplicadas no deploy (`prisma migrate deploy` faz parte do `build`).

## Deploy na Vercel + Neon

Pré-requisitos: repositório no GitHub e contas na Vercel e no Neon.

1. **Criar o projeto no Neon e copiar as duas connection strings.** Em *Connect*, copie:
   - **Pooled** (host com `-pooler`) → será a `DATABASE_URL` (runtime);
   - **Direct** (sem `-pooler`, desligue "Connection pooling") → será a `DATABASE_URL_UNPOOLED` (migrations).

   Ambas devem terminar com `?sslmode=require`. Com o Neon CLI, `neon env pull --file .env.local`
   grava as duas (e `NEON_BRANCH*`) localmente; a integração Neon da Vercel também cria
   `DATABASE_URL` e `DATABASE_URL_UNPOOLED` com esses nomes. Atenção: o Next dá prioridade ao
   `.env.local` sobre o `.env`, então com esse arquivo presente o `npm run dev` usa o banco do Neon.
   Para voltar ao Postgres local, apague/renomeie o `.env.local`.
2. **Importar o repo na Vercel.** Framework: Next.js (detectado). Não altere o *Build Command*:
   o `package.json` já define `prisma migrate deploy && next build`, e o `postinstall`
   roda `prisma generate`.
3. **Configurar as variáveis** (Settings > Environment Variables, escopo *Production*):

   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | connection string pooled do Neon |
   | `DATABASE_URL_UNPOOLED` | connection string direta do Neon |
   | `AUTH_SECRET` | `openssl rand -base64 32` |
   | `ENCRYPTION_KEY` | `openssl rand -base64 32` (**diferente da local**) |
   | `APP_URL` | `https://SEU-DOMINIO` (https obrigatório) |
   | `ALLOWED_LOGIN_EMAILS` | seus e-mails, separados por vírgula |
   | `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | e/ou `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` |
   | `ZENDESK_CLIENT_ID` / `ZENDESK_CLIENT_SECRET` | opcionais (só para conexões OAuth) |

   > O build roda `prisma migrate deploy` contra o banco de `DATABASE_URL_UNPOOLED`. Se for usar *Preview
   > Deployments*, não aponte o escopo *Preview* para o banco de produção: crie um branch do Neon
   > e use as strings dele nesse escopo.
4. **Ajustar os callbacks dos provedores de login** (troque `SEU-DOMINIO` pelo domínio real):
   - GitHub (Settings > Developer settings > OAuth Apps): `https://SEU-DOMINIO/api/auth/callback/github`
   - Google (Cloud Console > Credentials > OAuth client): `https://SEU-DOMINIO/api/auth/callback/google`
   - Microsoft: `https://SEU-DOMINIO/api/auth/callback/microsoft-entra-id`
   - Zendesk OAuth (se usar): `https://SEU-DOMINIO/api/zendesk/oauth/callback`

   O domínio do callback precisa bater com o `APP_URL`. Use um OAuth App separado do de
   desenvolvimento (ou adicione o callback de produção ao existente, quando o provedor permitir).
5. **Primeiro deploy.** Faça *Deploy*. O build aplica a migration inicial no Neon. Se
   faltar alguma variável obrigatória, o app responde com erro no boot e o log da função lista o que
   falta (sem mostrar valores). Depois do deploy, entre com um e-mail da `ALLOWED_LOGIN_EMAILS`;
   qualquer outro é recusado (*Access Denied*).
6. **Reconectar a Zendesk em produção.** O banco de produção começa vazio e a `ENCRYPTION_KEY`
   de produção é diferente da local, então **os tokens salvos localmente não servem** (nem
   podem ser copiados). Em `/connect` (ou `/settings`), conecte a instância de novo com
   e-mail + API token (ou OAuth), confirme "É você?" e reimporte suas views. Notas e views locais
   não são migradas.

### Segurança em produção

- Headers: CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS (ver
  `next.config.ts`). O `script-src` mantém `'unsafe-inline'` porque o Next e o `next-themes` injetam scripts inline.
- Tokens da Zendesk ficam criptografados (AES-256-GCM), nunca vão ao navegador nem aos logs
  (erros passam por `sanitize`, que remove `Bearer`, `email/token:…` e tokens).
- Se a `ENCRYPTION_KEY` mudar, todas as conexões precisam ser refeitas.
