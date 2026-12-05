import { protectedResourceMetadataUrl, appUrl, mcpUrl, SCOPES } from "./config";

/** CORS aberto (sem credenciais): permite o MCP Inspector no navegador. A autorização é por Bearer, não por cookie. */
const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

export const preflight = () => new Response(null, { status: 204, headers: CORS });

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return Response.json(body, { status: init.status ?? 200, headers: { ...CORS, "Cache-Control": "no-store", ...init.headers } });
}

export const withCors = (res: Response) => {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
};

/** 401 do /api/mcp, apontando o cliente para os metadados do recurso protegido (RFC 9728). */
export function unauthorized(description = "Token ausente, inválido ou expirado") {
  return json(
    { error: "invalid_token", error_description: description },
    {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer resource_metadata="${protectedResourceMetadataUrl()}"` },
    },
  );
}

export const protectedResourceMetadata = () => ({
  resource: mcpUrl(),
  authorization_servers: [appUrl()],
  scopes_supported: [...SCOPES],
  bearer_methods_supported: ["header"],
  resource_name: "Zendesk Companion",
});

export const authorizationServerMetadata = () => ({
  issuer: appUrl(),
  authorization_endpoint: `${appUrl()}/api/oauth/authorize`,
  token_endpoint: `${appUrl()}/api/oauth/token`,
  registration_endpoint: `${appUrl()}/api/oauth/register`,
  code_challenge_methods_supported: ["S256"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  response_types_supported: ["code"],
  token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
  scopes_supported: [...SCOPES],
});
