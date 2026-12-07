import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sunshineErrorResponse } from "@/lib/sunshine/http";
import { conversationDetail, sunshineAuth, userDetail } from "@/lib/sunshine/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Mensageria do solicitante do ticket: a identidade "messaging" dele na Zendesk é o id do usuário na Sunshine.
 * Com ?conversation=<id> devolve as mensagens, só se a conversa for desse solicitante.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/tickets/[connectionId]/[ticketId]/messaging">) {
  const userId = (await auth())?.user?.id;
  if (!userId) return json({ error: "unauthorized" }, 401);
  const { connectionId, ticketId } = await ctx.params;
  if (!/^\d{1,12}$/.test(ticketId)) return json({ error: "Ticket inválido." }, 400);
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId, confirmedAt: { not: null } } });
  if (!conn) return json({ error: "Conexão não encontrada." }, 404);
  const sunshine = await sunshineAuth(conn);
  if (!sunshine) return json({ configured: false });

  try {
    const { ticket } = await zendeskJson<{ ticket: { requester_id?: number } }>(conn, `/api/v2/tickets/${ticketId}.json`);
    if (!ticket.requester_id) return json({ configured: true, detail: null });
    const { identities } = await zendeskJson<{ identities?: { type?: string; value?: string }[] }>(
      conn, `/api/v2/users/${ticket.requester_id}/identities.json`,
    );
    const messagingId = identities?.find((i) => i.type === "messaging")?.value;
    if (!messagingId) return json({ configured: true, detail: null });
    const detail = await userDetail(sunshine, messagingId);
    const wanted = req.nextUrl.searchParams.get("conversation");
    if (!wanted) return json({ configured: true, detail });
    if (!detail.conversations.some((c) => c.id === wanted)) return json({ error: "Conversa não é deste solicitante." }, 404);
    return json(await conversationDetail(sunshine, wanted));
  } catch (err) {
    const response = sunshineErrorResponse(err);
    if (response) return response;
    if (err instanceof ZendeskAuthError) return json({ error: "Reconecte a instância na Zendesk." }, 409);
    if (err instanceof ZendeskApiError) return json({ error: "Não foi possível identificar o solicitante na Zendesk." }, 502);
    throw err;
  }
}
