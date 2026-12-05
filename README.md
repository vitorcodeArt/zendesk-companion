# Zendesk Companion

App Next.js para acompanhar views, tickets, SLA, aderência, score e notas da Zendesk.

## Setup

```bash
cp .env.example .env        # preencha DATABASE_URL, ENCRYPTION_KEY, AUTH_SECRET e um provedor de login
npm install
npx prisma migrate dev
npm run dev
```

`ENCRYPTION_KEY` (AES-256-GCM, 32 bytes em base64): `openssl rand -base64 32`.
Tokens ficam sempre criptografados no banco e nunca são enviados ao browser nem logados.

Scripts: `npm run lint`, `npm run typecheck`, `npm test`.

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
- Funcionalidades de admin (etapa 4) checam `connection.zendeskRole === "admin"` (ver
  `src/lib/zendesk/permissions.ts`) e ficam desabilitadas na UI para os demais.
