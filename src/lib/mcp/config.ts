/** URL pública do app, sempre de APP_URL (sem barra final). Em desenvolvimento cai em localhost:3000. */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.APP_URL?.trim();
  if (raw) return raw.replace(/\/+$/, "");
  if (env.NODE_ENV !== "production") return "http://localhost:3000";
  throw new Error("APP_URL não configurada");
}

export const mcpUrl = () => `${appUrl()}/api/mcp`;
export const protectedResourceMetadataUrl = () => `${appUrl()}/.well-known/oauth-protected-resource`;

export const SCOPES = ["tickets:read", "notes:write", "drafts:write"] as const;
export type Scope = (typeof SCOPES)[number];

/** Descrição em linguagem simples para a tela de consentimento. */
export const SCOPE_DESCRIPTIONS: Record<Scope, string> = {
  "tickets:read": "Ler seus tickets, SLAs, notas e as últimas mensagens de cada ticket",
  "notes:write": "Criar notas privadas (ficam só neste app, nunca vão para a Zendesk)",
  "drafts:write": "Salvar rascunhos de resposta para você revisar (nada é enviado ao cliente sem a sua aprovação)",
};

export const ACCESS_TOKEN_TTL_S = 60 * 60; // 1h
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 60 * 60; // 30 dias
export const AUTH_CODE_TTL_S = 60;

const PROD_REDIRECTS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

/** redirect_uris aceitas no DCR: allowlist fixa; em development, também http://localhost:* (e 127.0.0.1). */
export function isAllowedRedirectUri(uri: string, development = process.env.NODE_ENV === "development"): boolean {
  if (PROD_REDIRECTS.includes(uri)) return true;
  if (!development) return false;
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") && !u.hash;
  } catch {
    return false;
  }
}

/** Escopos pedidos (separados por espaço). Vazio → todos. Retorna null se algum for desconhecido. */
export function parseScopes(raw: string | null | undefined): Scope[] | null {
  const list = (raw ?? "").split(/\s+/).filter(Boolean);
  if (list.length === 0) return [...SCOPES];
  if (!list.every((s): s is Scope => (SCOPES as readonly string[]).includes(s))) return null;
  return [...new Set(list)];
}
