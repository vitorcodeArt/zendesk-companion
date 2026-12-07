import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { fetchViewTickets } from "@/lib/dashboard/server";
import { DEFAULT_RULES } from "@/lib/dashboard/derive";
import type { ConnectionSummary, DashboardResponse } from "@/lib/dashboard/types";

/**
 * GET /api/dashboard?c=<connectionId>&v=<trackedViewId>
 * Sem parâmetros usa a instância de trabalho (ou a primeira conexão confirmada) e a primeira view acompanhada.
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
    isAdmin: r.isAdminConnection && r.zendeskRole === "admin",
  }));
  const empty = (o: Partial<DashboardResponse>): NextResponse =>
    NextResponse.json({
      status: "ok", connections, connection: null, views: [], view: null, tickets: [], draftCounts: {}, rules,
      fetchedAt: new Date().toISOString(), ...o,
    } satisfies DashboardResponse);

  const row =
    rows.find((r) => r.id === req.nextUrl.searchParams.get("c")) ?? rows.find((r) => r.id === settings?.workConnectionId) ?? rows[0];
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
    const tickets = await fetchViewTickets(row, view.zendeskViewId);
    const grouped = await prisma.ticketDraft.groupBy({
      by: ["ticketId"], where: { connectionId: row.id, status: "PENDING" }, _count: { _all: true },
    });
    return empty({
      connection, views, view, tickets,
      draftCounts: Object.fromEntries(grouped.map((g) => [g.ticketId, g._count._all])),
    });
  } catch (err) {
    if (err instanceof ZendeskAuthError) return empty({ status: "needs_reconnect", connection: { ...connection, needsReconnect: true }, views, view });
    if (err instanceof ZendeskApiError) return NextResponse.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
