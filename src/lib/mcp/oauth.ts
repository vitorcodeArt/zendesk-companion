import { ADMIN_SCOPES, ACCESS_TOKEN_TTL_S, AUTH_CODE_TTL_S, REFRESH_TOKEN_TTL_S, mcpUrl, parseScopes, SCOPES } from "./config";
import { OAuthError } from "./register";
import { randomToken, safeEqualHex, sha256Hex, verifyPkce } from "./tokens";
import type { ClientRec, OAuthStore, TokenRec } from "./store";

export type TokenResponse = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

/** Gera o code (60s, uso único) depois do "Permitir". Devolve o code em claro; só o hash é salvo. */
export async function issueAuthCode(
  store: OAuthStore,
  p: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; scope: string; resource: string },
  now = Date.now(),
): Promise<string> {
  const code = randomToken();
  await store.createAuthCode({ ...p, codeHash: sha256Hex(code), expiresAt: new Date(now + AUTH_CODE_TTL_S * 1000) });
  return code;
}

async function authenticateClient(store: OAuthStore, clientId: string | null, secret: string | null): Promise<ClientRec> {
  if (!clientId) throw new OAuthError("invalid_client", "client_id é obrigatório", 401);
  const client = await store.getClient(clientId);
  if (!client) throw new OAuthError("invalid_client", "Cliente desconhecido", 401);
  if (client.secretHash) {
    if (!secret || !safeEqualHex(sha256Hex(secret), client.secretHash))
      throw new OAuthError("invalid_client", "client_secret inválido", 401);
  }
  return client;
}

async function mint(
  store: OAuthStore,
  p: { clientId: string; userId: string; scope: string; createdAt?: Date },
  now: number,
): Promise<TokenResponse> {
  const access = randomToken();
  const refresh = randomToken();
  await store.createToken({
    accessHash: sha256Hex(access),
    refreshHash: sha256Hex(refresh),
    clientId: p.clientId,
    userId: p.userId,
    scope: p.scope,
    expiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000),
    refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_S * 1000),
    createdAt: p.createdAt,
  });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: p.scope };
}

/** POST /api/oauth/token. `form` é o corpo application/x-www-form-urlencoded. */
export async function handleTokenRequest(store: OAuthStore, form: URLSearchParams, now = Date.now()): Promise<TokenResponse> {
  const grant = form.get("grant_type");
  const resource = form.get("resource");
  if (resource !== null && resource !== mcpUrl()) throw new OAuthError("invalid_target", "resource não corresponde a este servidor MCP");

  if (grant === "authorization_code") {
    const client = await authenticateClient(store, form.get("client_id"), form.get("client_secret"));
    const code = form.get("code");
    const verifier = form.get("code_verifier");
    const redirectUri = form.get("redirect_uri");
    if (!code || !verifier || !redirectUri) throw new OAuthError("invalid_request", "code, code_verifier e redirect_uri são obrigatórios");

    const rec = await store.consumeAuthCode(sha256Hex(code)); // uso único: a 2ª tentativa recebe null
    if (!rec) {
      throw new OAuthError("invalid_grant", "Código inválido ou já utilizado");
    }
    if (rec.clientId !== client.clientId) throw new OAuthError("invalid_grant", "Código emitido para outro cliente");
    if (rec.expiresAt.getTime() <= now) throw new OAuthError("invalid_grant", "Código expirado");
    if (rec.redirectUri !== redirectUri) throw new OAuthError("invalid_grant", "redirect_uri diferente da usada na autorização");
    if (!verifyPkce(verifier, rec.codeChallenge)) throw new OAuthError("invalid_grant", "code_verifier inválido");
    return mint(store, { clientId: client.clientId, userId: rec.userId, scope: rec.scope }, now);
  }

  if (grant === "refresh_token") {
    const client = await authenticateClient(store, form.get("client_id"), form.get("client_secret"));
    const refresh = form.get("refresh_token");
    if (!refresh) throw new OAuthError("invalid_request", "refresh_token é obrigatório");
    const old = await store.findByRefreshHash(sha256Hex(refresh));
    if (!old || old.clientId !== client.clientId) throw new OAuthError("invalid_grant", "refresh_token inválido");
    if (old.revokedAt) {
      // Reuso de um refresh já rotacionado: possível vazamento → derruba toda a autorização.
      await store.revokeAllFor(old.clientId, old.userId);
      throw new OAuthError("invalid_grant", "refresh_token já utilizado");
    }
    if (old.refreshExpiresAt.getTime() <= now) throw new OAuthError("invalid_grant", "refresh_token expirado");

    const granted = old.scope.split(" ");
    const requested = form.get("scope") ? parseScopes(form.get("scope")) : null;
    // escopos de administração pedidos mas não marcados pelo usuário são só ignorados
    const extra = (s: string) => !granted.includes(s) && !(ADMIN_SCOPES as readonly string[]).includes(s);
    if (form.get("scope") && (!requested || requested.some(extra)))
      throw new OAuthError("invalid_scope", `scope fora do concedido (${SCOPES.join(", ")})`);
    if (!(await store.revokeIfActive(old.id))) throw new OAuthError("invalid_grant", "refresh_token já utilizado");
    // Rotação: o antigo morre; o novo herda a data da autorização original.
    return mint(store, { clientId: old.clientId, userId: old.userId, scope: (requested?.filter((s) => granted.includes(s)) ?? granted).join(" "), createdAt: old.createdAt }, now);
  }

  throw new OAuthError("unsupported_grant_type", "grant_type deve ser authorization_code ou refresh_token");
}

export type McpPrincipal = { userId: string; clientId: string; scopes: string[]; tokenId: string };

/** Valida o Bearer do /api/mcp. Devolve null para qualquer problema (o chamador responde 401). */
export async function authenticateBearer(store: OAuthStore, header: string | null, now = Date.now()): Promise<McpPrincipal | null> {
  const m = header?.match(/^Bearer\s+([A-Za-z0-9_-]{20,128})$/i);
  if (!m) return null;
  const t: TokenRec | null = await store.findByAccessHash(sha256Hex(m[1]));
  if (!t || t.revokedAt || t.expiresAt.getTime() <= now) return null;
  // evita escrever no banco a cada chamada
  if (!t.lastUsedAt || now - t.lastUsedAt.getTime() > 60_000) await store.touch(t.id, new Date(now)).catch(() => {});
  return { userId: t.userId, clientId: t.clientId, scopes: t.scope.split(" "), tokenId: t.id };
}
