import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskJson } from "@/lib/zendesk/client";
import { ZendeskApiError } from "@/lib/zendesk/errors";
import { AdminHttpError } from "./errors";
import { factsFromTicket } from "./rules/simulate";

type Json = Record<string, unknown>;

/** Lê um ticket da própria instância para preencher a simulação (somente leitura). */
export async function scenarioFromTicket(conn: ZendeskConnection, ticketId: string) {
  if (!/^\d{1,15}$/.test(ticketId)) throw new AdminHttpError(400, "Informe o número do ticket.");
  try {
    const { ticket, users = [] } = await zendeskJson<{ ticket: Json; users?: Json[] }>(conn, `/api/v2/tickets/${ticketId}?include=users`);
    const { comments = [] } = await zendeskJson<{ comments?: Json[] }>(conn, `/api/v2/tickets/${ticketId}/comments?sort_order=desc&per_page=1`);
    const user = (id: unknown) => users.find((u) => u.id === id);
    return factsFromTicket({ ticket, requester: user(ticket.requester_id), assignee: user(ticket.assignee_id), lastComment: comments[0] });
  } catch (err) {
    if (err instanceof ZendeskApiError && err.status === 404) throw new AdminHttpError(404, `Ticket #${ticketId} não encontrado.`);
    throw err;
  }
}
