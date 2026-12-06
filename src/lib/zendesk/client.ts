import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { ZendeskAuthType } from "@/generated/prisma/enums";
import { ZendeskApiError, ZendeskAuthError } from "./errors";
import { refreshOAuthToken } from "./oauth";
import { logError } from "./sanitize";

export type ConnectionAuth = {
  id: string;
  subdomain: string;
  authType: ZendeskAuthType;
  accessTokenEnc: string | null;
  tokenExpiresAt: Date | null;
  apiEmail: string | null;
  apiTokenEnc: string | null;
};

const MAX_RETRIES_429 = 3;
const MAX_WAIT_MS = 60_000;
const EXPIRY_SKEW_MS = 60_000;

/**
 * Valor do header Authorization. Nunca logar o retorno.
 * - OAUTH: Bearer, renovando automaticamente se estiver perto de expirar.
 * - API_TOKEN: Basic base64("{email}/token:{token}"). Sem refresh.
 */
export async function getAuthHeader(conn: ConnectionAuth): Promise<string> {
  if (conn.authType === ZendeskAuthType.API_TOKEN) {
    if (!conn.apiEmail || !conn.apiTokenEnc) throw new ZendeskAuthError(conn.id);
    const raw = `${conn.apiEmail}/token:${decrypt(conn.apiTokenEnc)}`;
    return `Basic ${Buffer.from(raw).toString("base64")}`;
  }
  if (!conn.accessTokenEnc) throw new ZendeskAuthError(conn.id);
  const expiring =
    conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() - Date.now() < EXPIRY_SKEW_MS;
  if (expiring) {
    try {
      return `Bearer ${await refreshOAuthToken(conn.id)}`;
    } catch {
      await markNeedsReconnect(conn.id);
      throw new ZendeskAuthError(conn.id);
    }
  }
  return `Bearer ${decrypt(conn.accessTokenEnc)}`;
}

async function markNeedsReconnect(id: string) {
  await prisma.zendeskConnection.update({ where: { id }, data: { needsReconnect: true } });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryAfterMs(res: Response, attempt: number): number {
  const secs = Number(res.headers.get("Retry-After"));
  const ms = Number.isFinite(secs) && secs > 0 ? secs * 1000 : 2 ** attempt * 1000;
  return Math.min(ms, MAX_WAIT_MS);
}

/** `pathOrUrl` é um caminho (/api/v2/...) ou uma URL absoluta do mesmo subdomínio. */
export async function zendeskFetch(
  conn: ConnectionAuth,
  pathOrUrl: string,
  init: RequestInit = {},
): Promise<Response> {
  const base = `https://${conn.subdomain}.zendesk.com`;
  const url = new URL(pathOrUrl, base);
  // Nunca enviar credenciais para outro host (ex.: next_page malicioso).
  if (url.origin !== base) throw new ZendeskApiError(0, "URL fora da instância Zendesk");

  let refreshedOnce = false;
  let attempt429 = 0;
  for (;;) {
    const auth = await getAuthHeader(conn);
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { Accept: "application/json", ...init.headers, Authorization: auth },
      });
    } catch (err) {
      logError(`falha de rede em ${url.pathname}`, err, [auth]);
      throw new ZendeskApiError(0, "Falha de rede ao acessar a Zendesk");
    }

    if (res.status === 429 && attempt429 < MAX_RETRIES_429) {
      await sleep(retryAfterMs(res, attempt429++));
      continue;
    }

    if (res.status === 401) {
      if (conn.authType === ZendeskAuthType.OAUTH && !refreshedOnce && conn.accessTokenEnc) {
        refreshedOnce = true;
        try {
          await refreshOAuthToken(conn.id);
          conn = await prisma.zendeskConnection.findUniqueOrThrow({ where: { id: conn.id } });
          continue;
        } catch {
          /* cai no bloco abaixo */
        }
      }
      await markNeedsReconnect(conn.id);
      throw new ZendeskAuthError(conn.id);
    }

    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 2000);
      throw new ZendeskApiError(res.status, `Zendesk respondeu ${res.status} em ${url.pathname}`, detail);
    }
    return res;
  }
}

export async function zendeskJson<T>(conn: ConnectionAuth, path: string, init?: RequestInit): Promise<T> {
  return (await zendeskFetch(conn, path, init)).json() as Promise<T>;
}

/** Percorre `next_page` acumulando `key` de cada página. */
export async function zendeskPaginate<T>(
  conn: ConnectionAuth,
  path: string,
  key: string,
  maxPages = 50,
): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = path;
  for (let i = 0; next && i < maxPages; i++) {
    const body: Record<string, unknown> & { next_page?: string | null } = await zendeskJson(conn, next);
    out.push(...((body[key] as T[] | undefined) ?? []));
    next = body.next_page ?? null;
  }
  return out;
}
