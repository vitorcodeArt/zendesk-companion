import { z } from "zod";
import { SCOPES, isAllowedRedirectUri, mcpUrl } from "./config";
import { randomToken, sha256Hex } from "./tokens";
import type { OAuthStore } from "./store";

export class OAuthError extends Error {
  constructor(
    public readonly code: string,
    public readonly description: string,
    public readonly status = 400,
  ) {
    super(description);
  }
}

const MAX_CLIENTS = 1000; // o endpoint é público: limita o crescimento da tabela

const body = z.object({
  redirect_uris: z.array(z.string().max(2048)).min(1).max(5),
  client_name: z.string().trim().max(100).optional(),
  token_endpoint_auth_method: z.enum(["none", "client_secret_post"]).default("none"),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  scope: z.string().max(500).optional(),
});

/** Dynamic Client Registration (RFC 7591). Só aceita redirect_uris da allowlist. */
export async function registerClient(store: OAuthStore, raw: unknown, development = process.env.NODE_ENV === "development") {
  const parsed = body.safeParse(raw);
  if (!parsed.success) {
    const redirectIssue = parsed.error.issues.some((i) => i.path[0] === "redirect_uris");
    throw new OAuthError(
      redirectIssue ? "invalid_redirect_uri" : "invalid_client_metadata",
      redirectIssue ? "redirect_uris é obrigatório" : `Metadados inválidos: ${parsed.error.issues[0]?.path.join(".")}`,
    );
  }
  const m = parsed.data;
  const bad = m.redirect_uris.find((u) => !isAllowedRedirectUri(u, development));
  if (bad) throw new OAuthError("invalid_redirect_uri", "redirect_uri não permitida para este servidor");
  if (m.grant_types?.some((g) => g !== "authorization_code" && g !== "refresh_token"))
    throw new OAuthError("invalid_client_metadata", "grant_types não suportado");
  if (m.response_types?.some((r) => r !== "code")) throw new OAuthError("invalid_client_metadata", "response_types não suportado");
  if (m.scope && m.scope.split(/\s+/).some((s) => s && !(SCOPES as readonly string[]).includes(s)))
    throw new OAuthError("invalid_client_metadata", "scope desconhecido");
  if ((await store.countClients()) >= MAX_CLIENTS) throw new OAuthError("temporarily_unavailable", "Limite de clientes atingido", 429);

  const clientId = `mcp_${randomToken().slice(0, 32)}`;
  const secret = m.token_endpoint_auth_method === "client_secret_post" ? randomToken() : null;
  const name = m.client_name || "Cliente MCP";
  await store.createClient({ clientId, secretHash: secret ? sha256Hex(secret) : null, name, redirectUris: m.redirect_uris });

  return {
    client_id: clientId,
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: m.redirect_uris,
    token_endpoint_auth_method: m.token_endpoint_auth_method,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: (m.scope?.trim() || SCOPES.join(" ")),
    resource: mcpUrl(),
  };
}
