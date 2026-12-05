import { SCOPES, mcpUrl, parseScopes, type Scope } from "./config";
import { isValidChallenge } from "./tokens";
import type { ClientRec, OAuthStore } from "./store";

export type AuthorizeParams = {
  client: ClientRec;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scopes: Scope[];
  resource: string;
};

export type AuthorizeCheck =
  /** Erro ANTES de validar client/redirect_uri: nunca redirecionar; mostrar erro ao usuário. */
  | { ok: false; redirectable: false; error: string; description: string }
  /** Erro depois: pode voltar ao client com ?error=…&state=… */
  | { ok: false; redirectable: true; redirectUri: string; state: string | null; error: string; description: string }
  | ({ ok: true } & AuthorizeParams);

/** Valida os parâmetros do /authorize (OAuth 2.1 + PKCE S256 + RFC 8707). */
export async function validateAuthorizeRequest(store: OAuthStore, q: URLSearchParams): Promise<AuthorizeCheck> {
  const fatal = (description: string): AuthorizeCheck => ({ ok: false, redirectable: false, error: "invalid_request", description });

  const clientId = q.get("client_id");
  const redirectUri = q.get("redirect_uri");
  if (!clientId || !redirectUri) return fatal("client_id e redirect_uri são obrigatórios");
  const client = await store.getClient(clientId);
  if (!client) return fatal("client_id desconhecido");
  if (!client.redirectUris.includes(redirectUri)) return fatal("redirect_uri não corresponde ao cliente registrado");

  const state = q.get("state");
  const back = (error: string, description: string): AuthorizeCheck => ({
    ok: false, redirectable: true, redirectUri, state, error, description,
  });

  if (q.get("response_type") !== "code") return back("unsupported_response_type", "response_type deve ser code");
  if (!state || state.length > 512) return back("invalid_request", "state é obrigatório (até 512 caracteres)");
  const challenge = q.get("code_challenge");
  if (!challenge || !isValidChallenge(challenge)) return back("invalid_request", "code_challenge (S256) é obrigatório");
  if (q.get("code_challenge_method") !== "S256") return back("invalid_request", "code_challenge_method deve ser S256");

  const resource = q.get("resource");
  if (resource !== null && resource !== mcpUrl()) return back("invalid_target", "resource não corresponde a este servidor MCP");

  const scopes = parseScopes(q.get("scope"));
  if (!scopes) return back("invalid_scope", `scope inválido (aceitos: ${SCOPES.join(", ")})`);

  return { ok: true, client, redirectUri, state, codeChallenge: challenge, scopes, resource: mcpUrl() };
}
