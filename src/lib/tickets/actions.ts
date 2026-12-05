"use server";

import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zendeskFetch } from "@/lib/zendesk/client";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

export type SendResult = { ok: true } | { ok: false; error: string };

const input = z.object({
  connectionId: z.string().min(1),
  ticketId: z.string().regex(/^\d+$/),
  body: z.string().trim().min(1, "A resposta está vazia").max(10_000, "Resposta longa demais (máx. 10.000 caracteres)"),
});

/**
 * Publica um comentário PÚBLICO no ticket (visível ao cliente). Só deve ser chamada após
 * confirmação explícita do usuário na UI. Nunca registra o corpo da mensagem em log.
 */
export async function postPublicReply(raw: { connectionId: string; ticketId: string; body: string }): Promise<SendResult> {
  const userId = await requireUserId();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { connectionId, ticketId, body } = parsed.data;

  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return { ok: false, error: "Conexão não encontrada" };
  if (conn.needsReconnect) return { ok: false, error: "Reconecte a instância antes de enviar." };

  try {
    await zendeskFetch(conn, `/api/v2/tickets/${ticketId}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: { comment: { body, public: true } } }),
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
