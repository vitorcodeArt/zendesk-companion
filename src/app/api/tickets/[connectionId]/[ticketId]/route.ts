import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { getCustomStatuses } from "@/lib/zendesk/custom-statuses";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { normalizeTicket, slaMetricsOf, type RawOrg, type RawTicket, type RawUser } from "@/lib/dashboard/normalize";
import { buildCommentsView, type CommentUser, type RawComment } from "@/lib/tickets/comments";
import type { NormalizedTicket, SlaMetric, TicketDetailResponse } from "@/lib/dashboard/types";

const CACHE_TTL_MS = 2 * 60_000;

type CachedTicket = { ticket: NormalizedTicket; slaMetrics: SlaMetric[]; requesterId: number | null };

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/tickets/[connectionId]/[ticketId]">) {
  const { connectionId, ticketId } = await ctx.params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!/^\d+$/.test(ticketId)) return NextResponse.json({ error: "invalid ticket id" }, { status: 400 });

  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (conn.needsReconnect) return NextResponse.json({ status: "needs_reconnect" }, { status: 409 });

  try {
    // Ticket + SLA: cache se recente.
    const cached = await prisma.ticketCache.findUnique({
      where: { connectionId_zendeskTicketId: { connectionId, zendeskTicketId: ticketId } },
    });
    let base: CachedTicket;
    const cachedBase = cached?.data as unknown as CachedTicket | undefined;
    // cache de versões antigas não tem statusKey: ignora
    if (cached && cachedBase?.ticket?.statusKey && Date.now() - cached.fetchedAt.getTime() < CACHE_TTL_MS) {
      base = cachedBase;
    } else {
      const res = await zendeskJson<{ ticket: RawTicket & { requester_id?: number }; users?: RawUser[]; organizations?: RawOrg[] }>(
        conn, `/api/v2/tickets/${ticketId}.json?include=slas,users,organizations`,
      );
      base = {
        ticket: normalizeTicket(
          res.ticket,
          new Map((res.users ?? []).map((u) => [u.id, u])),
          new Map((res.organizations ?? []).map((o) => [o.id, o])),
          { connectionId, subdomain: conn.subdomain },
          await getCustomStatuses(conn),
        ),
        slaMetrics: slaMetricsOf(res.ticket),
        requesterId: res.ticket.requester_id ?? null,
      };
      await prisma.ticketCache.upsert({
        where: { connectionId_zendeskTicketId: { connectionId, zendeskTicketId: ticketId } },
        create: { connectionId, zendeskTicketId: ticketId, data: base as never },
        update: { data: base as never, fetchedAt: new Date() },
      });
    }

    // Comentários: sempre ao vivo (a aderência depende deles).
    const cm = await zendeskJson<{ comments?: RawComment[]; users?: CommentUser[] }>(
      conn, `/api/v2/tickets/${ticketId}/comments.json?include=users&sort_order=desc&per_page=100`,
    );
    const view = buildCommentsView(cm.comments ?? [], cm.users ?? [], base.requesterId);

    const notes = await prisma.ticketNote.findMany({
      where: { connectionId, zendeskTicketId: ticketId },
      orderBy: { createdAt: "desc" },
    });

    const body: TicketDetailResponse = {
      ticket: base.ticket,
      slaMetrics: base.slaMetrics,
      ...view,
      notes: notes.map((n) => ({
        id: n.id, kind: n.kind, body: n.body, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString(),
      })),
      fetchedAt: new Date().toISOString(),
    };
    return NextResponse.json(body);
  } catch (err) {
    if (err instanceof ZendeskAuthError) return NextResponse.json({ status: "needs_reconnect" }, { status: 409 });
    if (err instanceof ZendeskApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
    }
    throw err;
  }
}
