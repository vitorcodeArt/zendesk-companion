import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { fetchTicketDetail } from "@/lib/dashboard/server";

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
    return NextResponse.json(await fetchTicketDetail(conn, ticketId));
  } catch (err) {
    if (err instanceof ZendeskAuthError) return NextResponse.json({ status: "needs_reconnect" }, { status: 409 });
    if (err instanceof ZendeskApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
    }
    throw err;
  }
}
