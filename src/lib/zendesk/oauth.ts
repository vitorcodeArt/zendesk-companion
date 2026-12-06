import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { logError } from "./sanitize";

/** Credenciais do OAuth client: as da conexão (se houver) ou as globais do ambiente. */
export type OAuthClientCreds = { clientId: string; clientSecret: string };

type ConnCreds = { oauthClientId: string | null; oauthClientSecretEnc: string | null };

export function globalOAuthCreds(): OAuthClientCreds | null {
  const { ZENDESK_CLIENT_ID: id, ZENDESK_CLIENT_SECRET: secret } = process.env;
  return id && secret ? { clientId: id, clientSecret: secret } : null;
}

export function oauthConfigured() {
  return globalOAuthCreds() !== null;
}

/** Cliente da conexão tem prioridade; sem ele, usa os globais. null se não houver nenhum. */
export function credsForConnection(conn: ConnCreds): OAuthClientCreds | null {
  if (conn.oauthClientId && conn.oauthClientSecretEnc) {
    return { clientId: conn.oauthClientId, clientSecret: decrypt(conn.oauthClientSecretEnc) };
  }
  return globalOAuthCreds();
}

/**
 * Escopo pedido: "read write" para conexão de administração, "read" para as demais.
 * Alternativa mais restrita: escopos por recurso (ex.: "triggers:read triggers:write"); ver README.
 */
export function oauthScope(isAdminConnection: boolean) {
  return isAdminConnection ? "read write" : "read";
}

export function oauthRedirectUri() {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/api/zendesk/oauth/callback`;
}

export function buildAuthorizeUrl(subdomain: string, state: string, creds: OAuthClientCreds, scope = "read") {
  const u = new URL(`https://${subdomain}.zendesk.com/oauth/authorizations/new`);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: creds.clientId,
    redirect_uri: oauthRedirectUri(),
    scope,
    state,
  }).toString();
  return u.toString();
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

async function tokenRequest(
  subdomain: string,
  creds: OAuthClientCreds,
  scope: string,
  body: Record<string, string>,
): Promise<TokenResponse> {
  const res = await fetch(`https://${subdomain}.zendesk.com/oauth/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: oauthRedirectUri(),
      scope,
      ...body,
    }),
  });
  if (!res.ok) throw new Error(`token endpoint respondeu ${res.status}`);
  return res.json();
}

export function exchangeCode(subdomain: string, code: string, creds: OAuthClientCreds, scope = "read") {
  return tokenRequest(subdomain, creds, scope, { grant_type: "authorization_code", code });
}

/** Renova o access token OAuth e persiste. Retorna o novo access token em claro. */
export async function refreshOAuthToken(connectionId: string): Promise<string> {
  const conn = await prisma.zendeskConnection.findUniqueOrThrow({ where: { id: connectionId } });
  if (!conn.refreshTokenEnc) throw new Error("Sem refresh token");
  const creds = credsForConnection(conn);
  if (!creds) throw new Error("Sem credenciais de OAuth client");
  const refresh = decrypt(conn.refreshTokenEnc);
  try {
    const t = await tokenRequest(conn.subdomain, creds, oauthScope(conn.isAdminConnection), {
      grant_type: "refresh_token",
      refresh_token: refresh,
    });
    await prisma.zendeskConnection.update({
      where: { id: connectionId },
      data: {
        accessTokenEnc: encrypt(t.access_token),
        refreshTokenEnc: t.refresh_token ? encrypt(t.refresh_token) : conn.refreshTokenEnc,
        tokenExpiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
        needsReconnect: false,
      },
    });
    return t.access_token;
  } catch (err) {
    logError("falha ao renovar token OAuth", err, [refresh, creds.clientSecret]);
    throw err;
  }
}
