import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { logError } from "./sanitize";

export function oauthConfigured() {
  return Boolean(process.env.ZENDESK_CLIENT_ID && process.env.ZENDESK_CLIENT_SECRET);
}

export function oauthRedirectUri() {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/api/zendesk/oauth/callback`;
}

export function buildAuthorizeUrl(subdomain: string, state: string) {
  const u = new URL(`https://${subdomain}.zendesk.com/oauth/authorizations/new`);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: process.env.ZENDESK_CLIENT_ID!,
    redirect_uri: oauthRedirectUri(),
    scope: "read",
    state,
  }).toString();
  return u.toString();
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

async function tokenRequest(subdomain: string, body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`https://${subdomain}.zendesk.com/oauth/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.ZENDESK_CLIENT_ID,
      client_secret: process.env.ZENDESK_CLIENT_SECRET,
      redirect_uri: oauthRedirectUri(),
      scope: "read",
      ...body,
    }),
  });
  if (!res.ok) throw new Error(`token endpoint respondeu ${res.status}`);
  return res.json();
}

export function exchangeCode(subdomain: string, code: string) {
  return tokenRequest(subdomain, { grant_type: "authorization_code", code });
}

/** Renova o access token OAuth e persiste. Retorna o novo access token em claro. */
export async function refreshOAuthToken(connectionId: string): Promise<string> {
  const conn = await prisma.zendeskConnection.findUniqueOrThrow({ where: { id: connectionId } });
  if (!conn.refreshTokenEnc) throw new Error("Sem refresh token");
  const refresh = decrypt(conn.refreshTokenEnc);
  try {
    const t = await tokenRequest(conn.subdomain, { grant_type: "refresh_token", refresh_token: refresh });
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
    logError("falha ao renovar token OAuth", err, [refresh]);
    throw err;
  }
}
