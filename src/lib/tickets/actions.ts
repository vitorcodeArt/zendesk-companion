"use server";

import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hasContent, MAX_HTML_BYTES, MAX_IMAGES, sanitizeCommentHtml } from "@/lib/tickets/rich-text";
import { zendeskFetch } from "@/lib/zendesk/client";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

export type SendResult = { ok: true } | { ok: false; error: string };

const input = z.object({
  connectionId: z.string().min(1),
  ticketId: z.string().regex(/^\d+$/),
  body: z.string().trim().max(10_000, "Resposta longa demais (máx. 10.000 caracteres)"),
  /** Versão formatada; quando presente, é ela que vai para a Zendesk. */
  html: z.string().max(200_000).optional(),
  /** Tokens de anexos já enviados à Zendesk. */
  uploads: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,200}$/)).max(MAX_IMAGES).optional(),
  /** false = nota interna (o cliente não vê). */
  isPublic: z.boolean().default(true),
});

export type ReplyInput = z.input<typeof input>;

/**
 * Publica um comentário no ticket: público (visível ao cliente) ou nota interna. Só deve ser chamada após
 * confirmação explícita do usuário na UI. Nunca registra o corpo da mensagem em log.
 */
export async function postReply(raw: ReplyInput): Promise<SendResult> {
  const userId = await requireUserId();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { connectionId, ticketId, body, html, uploads, isPublic } = parsed.data;

  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return { ok: false, error: "Conexão não encontrada" };
  if (conn.needsReconnect) return { ok: false, error: "Reconecte a instância antes de enviar." };

  const clean = html === undefined ? null : sanitizeCommentHtml(html, conn.subdomain);
  if (clean === null ? !body : !hasContent(clean)) return { ok: false, error: "A resposta está vazia" };
  if (clean !== null && new TextEncoder().encode(clean).length > MAX_HTML_BYTES) {
    return { ok: false, error: "Resposta longa demais para um comentário da Zendesk." };
  }
  const comment = {
    ...(clean === null ? { body } : { html_body: clean }),
    public: isPublic,
    ...(uploads?.length ? { uploads } : {}),
  };

  try {
    await zendeskFetch(conn, `/api/v2/tickets/${ticketId}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: { comment } }),
    });
  } catch (err) {
    if (err instanceof ZendeskAuthError) return { ok: false, error: "Credenciais inválidas. Reconecte a instância." };
    if (err instanceof ZendeskApiError) {
      if (err.status === 403) {
        return {
          ok: false,
          error:
            "Sem permissão para responder. Conexões OAuth têm só leitura; use e-mail + API token, ou peça permissão de agente.",
        };
      }
      if (err.status === 404) return { ok: false, error: "Ticket não encontrado." };
      if (err.status === 422) return { ok: false, error: "A Zendesk recusou o comentário (o ticket pode estar fechado)." };
    }
    return { ok: false, error: "Não foi possível enviar a resposta. Tente novamente." };
  }

  // O SLA e a aderência mudam com a resposta: descarta o cache do ticket.
  await prisma.ticketCache.deleteMany({ where: { connectionId, zendeskTicketId: ticketId } });
  return { ok: true };
}
