import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { getResource } from "@/lib/admin/resources";

/** Pendentes primeiro, depois as 100 decididas mais recentes. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/proposals">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const [pending, decided] = await Promise.all([
      prisma.adminProposal.findMany({ where: { connectionId: conn.id, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
      prisma.adminProposal.findMany({ where: { connectionId: conn.id, status: { not: "PENDING" } }, orderBy: { createdAt: "desc" }, take: 100 }),
    ]);
    return adminJson({
      proposals: [...pending, ...decided].map((p) => ({
        id: p.id, resource: p.resource, resourceLabel: getResource(p.resource)?.label ?? p.resource, resourceId: p.resourceId,
        action: p.action, before: p.before, after: p.after, reason: p.reason, ticketId: p.ticketId, ticketSubdomain: p.ticketSubdomain, status: p.status, error: p.error, createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return adminError(err);
  }
}
