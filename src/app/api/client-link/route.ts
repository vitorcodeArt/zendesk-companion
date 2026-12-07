import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getResource } from "@/lib/admin/resources";
import { prisma } from "@/lib/db";
import { linkedInstance, userInstances } from "@/lib/links/server";
import { suggestInstance } from "@/lib/links/suggest";
import type { ClientLinkResponse } from "@/lib/links/types";

/**
 * GET /api/client-link?c=<conexão>&t=<ticket>&org=<id>&name=<organização>
 * O que o painel precisa saber sobre o cliente do ticket. Só lê o banco do app.
 */
export async function GET(req: NextRequest) {
  const userId = (await auth())?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const { instances, workConnectionId } = await userInstances(userId);
  const current = instances.find((i) => i.id === q.get("c"));
  if (!current) return NextResponse.json({ error: "Conexão não encontrada" }, { status: 404 });

  const others = instances.filter((i) => i.id !== current.id);
  const link = await linkedInstance(userId, current.id, q.get("org"));
  const ticketId = q.get("t") ?? "";
  const proposals = /^\d{1,12}$/.test(ticketId)
    ? await prisma.adminProposal.findMany({
        where: {
          userId, ticketId,
          OR: [{ ticketSubdomain: current.subdomain }, { ticketSubdomain: null, connectionId: current.id }],
        },
        orderBy: { createdAt: "desc" }, take: 20,
        include: { connection: { select: { id: true, subdomain: true } } },
      })
    : [];

  const body: ClientLinkResponse = {
    workConnectionId,
    instances: others,
    link: link ? { id: link.id, targetConnectionId: link.targetConnectionId } : null,
    suggestedId: link ? null : suggestInstance(q.get("name") ?? "", others),
    proposals: proposals.map((p) => ({
      id: p.id, action: p.action, status: p.status, reason: p.reason,
      resourceLabel: getResource(p.resource)?.label ?? p.resource,
      connectionId: p.connection.id, subdomain: p.connection.subdomain,
    })),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
