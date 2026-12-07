import type { ZendeskConnection } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { getCustomStatuses } from "@/lib/zendesk/custom-statuses";
import { normalizeTicket, normalizeTickets, slaMetricsOf, type RawOrg, type RawTicket, type RawUser } from "@/lib/dashboard/normalize";
import { buildCommentsView, type CommentUser, type RawComment } from "@/lib/tickets/comments";
import type { NormalizedTicket, SlaMetric, TicketDetailResponse } from "@/lib/dashboard/types";

// Leituras da Zendesk compartilhadas pelas rotas HTTP do painel e pelas tools do MCP.
// Lançam ZendeskAuthError / ZendeskApiError; quem chama decide como responder.

const MAX_PAGES = 3; // 300 tickets por view
const CACHE_TTL_MS = 2 * 60_000;

type Page = { tickets?: RawTicket[]; users?: RawUser[]; organizations?: RawOrg[]; next_page?: string | null };
type CachedTicket = { ticket: NormalizedTicket; slaMetrics: SlaMetric[]; requesterId: number | null };

export async function fetchViewTickets(conn: ZendeskConnection, zendeskViewId: string): Promise<NormalizedTicket[]> {
  const tickets: RawTicket[] = [];
  const users = new Map<number, RawUser>();
  const orgs = new Map<number, RawOrg>();
  let next: string | null = `/api/v2/views/${zendeskViewId}/tickets.json?include=users,organizations,slas&per_page=100`;
  for (let i = 0; next && i < MAX_PAGES; i++) {
    const page: Page = await zendeskJson<Page>(conn, next);
    tickets.push(...(page.tickets ?? []));
    page.users?.forEach((u) => users.set(u.id, u));
    page.organizations?.forEach((o) => orgs.set(o.id, o));
    next = page.next_page ?? null;
  }
  const statuses = await getCustomStatuses(conn);
  return normalizeTickets(tickets, [...users.values()], [...orgs.values()], { connectionId: conn.id, subdomain: conn.subdomain }, statuses);
}

export async function fetchTicketDetail(conn: ZendeskConnection, ticketId: string): Promise<TicketDetailResponse> {
  const connectionId = conn.id;
  // Ticket + SLA: cache se recente.
  const cached = await prisma.ticketCache.findUnique({
    where: { connectionId_zendeskTicketId: { connectionId, zendeskTicketId: ticketId } },
  });
  let base: CachedTicket;
  const cachedBase = cached?.data as unknown as CachedTicket | undefined;
  // cache de versões antigas não tem statusKey/organizationId/brandId: ignora
  if (cached && cachedBase?.ticket?.statusKey && cachedBase.ticket.organizationId !== undefined && cachedBase.ticket.brandId !== undefined && Date.now() - cached.fetchedAt.getTime() < CACHE_TTL_MS) {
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

  const [notes, drafts] = await Promise.all([
    prisma.ticketNote.findMany({ where: { connectionId, zendeskTicketId: ticketId }, orderBy: { createdAt: "desc" } }),
    prisma.ticketDraft.findMany({ where: { connectionId, ticketId, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
  ]);

  return {
    ticket: base.ticket,
    slaMetrics: base.slaMetrics,
    ...view,
    notes: notes.map((n) => ({
      id: n.id, kind: n.kind, body: n.body, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString(),
    })),
    drafts: drafts.map((d) => ({ id: d.id, body: d.body, source: d.source, createdAt: d.createdAt.toISOString() })),
    fetchedAt: new Date().toISOString(),
  };
}
