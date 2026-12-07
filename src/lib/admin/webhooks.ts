/** Teste e invocações de webhooks. As respostas passam por mascaramento antes de sair do servidor. */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskJson } from "@/lib/zendesk/client";
import { redactSecrets } from "./changes";

type Json = Record<string, unknown>;
const path = (id: string) => `/api/v2/webhooks/${encodeURIComponent(id)}`;

export async function sendWebhookTest(conn: ZendeskConnection, id: string, payload: string) {
  const { webhook } = await zendeskJson<{ webhook: Json }>(conn, path(id));
  // valores originais vão só para a Zendesk; a autenticação e o segredo ela reaproveita pelo webhook_id
  const request = {
    endpoint: webhook.endpoint, http_method: webhook.http_method, request_format: webhook.request_format,
    ...(webhook.http_method === "GET" || webhook.http_method === "DELETE" ? {} : { payload }),
  };
  const body = await zendeskJson<{ response?: { status_code?: number; payload?: unknown } }>(
    conn, `/api/v2/webhooks/test?webhook_id=${encodeURIComponent(id)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request }) },
  );
  const text = body.response?.payload;
  return {
    status: body.response?.status_code ?? null,
    // cabeçalhos da resposta não são repassados (podem trazer cookies e tokens)
    body: (typeof text === "string" ? text : JSON.stringify(text ?? "")).slice(0, 2000),
  };
}

export async function listInvocations(conn: ZendeskConnection, id: string) {
  const body = await zendeskJson<{ invocations?: Json[] }>(conn, `${path(id)}/invocations?page[size]=25&sort=-latest_completed_at`);
  return redactSecrets(body.invocations ?? []);
}
