import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { getCustomStatuses } from "@/lib/zendesk/custom-statuses";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { normalizeTickets, type RawOrg, type RawTicket, type RawUser } from "@/lib/dashboard/normalize";
import { DEFAULT_RULES } from "@/lib/dashboard/derive";
import type { ConnectionSummary, DashboardResponse } from "@/lib/dashboard/types";

const MAX_PAGES = 3; // 300 tickets por view

type Page = { tickets?: RawTicket[]; users?: RawUser[]; organizations?: RawOrg[]; next_page?: string | null };

/**
 * GET /api/dashboard?c=<connectionId>&v=<trackedViewId>
 * Sem parâmetros usa a primeira conexão confirmada e a primeira view acompanhada.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const rules = settings
    ? { warnDays: settings.warnDays, criticalDays: settings.criticalDays, businessDays: settings.businessDays }
    : DEFAULT_RULES;

  const rows = await prisma.zendeskConnection.findMany({
    where: { userId, confirmedAt: { not: null } },
    orderBy: { createdAt: "asc" },
  });
  const connections: ConnectionSummary[] = rows.map((r) => ({
    id: r.id, subdomain: r.subdomain, authType: r.authType, needsReconnect: r.needsReconnect,
  }));
  const empty = (o: Partial<DashboardResponse>): NextResponse =>
    NextResponse.json({
      status: "ok", connections, connection: null, views: [], view: null, tickets: [], rules,
      fetchedAt: new Date().toISOString(), ...o,
    } satisfies DashboardResponse);

  const row = rows.find((r) => r.id === req.nextUrl.searchParams.get("c")) ?? rows[0];
  if (!row) return empty({ status: "no_connection" });
  const connection = connections.find((c) => c.id === row.id)!;

  const views = (await prisma.trackedView.findMany({
    where: { connectionId: row.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  })).map((v) => ({ id: v.id, zendeskViewId: v.zendeskViewId, title: v.title ?? `View ${v.zendeskViewId}`, isDefault: v.isDefault }));
  const view = views.find((v) => v.id === req.nextUrl.searchParams.get("v")) ?? views[0] ?? null;

  if (row.needsReconnect) return empty({ status: "needs_reconnect", connection, views, view });
  if (!view || !/^\d+$/.test(view.zendeskViewId)) return empty({ status: "no_views", connection, views, view: null });

  try {
    const tickets: RawTicket[] = [];
    const users = new Map<number, RawUser>();
    const orgs = new Map<number, RawOrg>();
    let next: string | null =
      `/api/v2/views/${view.zendeskViewId}/tickets.json?include=users,organizations,slas&per_page=100`;
    for (let i = 0; next && i < MAX_PAGES; i++) {
      const page: Page = await zendeskJson<Page>(row, next);
      tickets.push(...(page.tickets ?? []));
      page.users?.forEach((u) => users.set(u.id, u));
      page.organizations?.forEach((o) => orgs.set(o.id, o));
      next = page.next_page ?? null;
    }
    const statuses = await getCustomStatuses(row);
    return empty({
      connection, views, view,
      tickets: normalizeTickets(tickets, [...users.values()], [...orgs.values()], {
        connectionId: row.id, subdomain: row.subdomain,
      }, statuses),
    });
  } catch (err) {
    if (err instanceof ZendeskAuthError) return empty({ status: "needs_reconnect", connection: { ...connection, needsReconnect: true }, views, view });
    if (err instanceof ZendeskApiError) return NextResponse.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
