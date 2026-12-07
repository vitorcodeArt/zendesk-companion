import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";
import { getResource } from "@/lib/admin/resources";
import { planUndo } from "@/lib/admin/undo";

const query = z.object({
  resource: z.string().max(50).optional(),
  action: z.enum(["CREATE", "UPDATE", "DELETE", "REORDER", "BULK", "TEST"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(100).optional(),
});

/** Histórico da instância, mais recentes primeiro. `undoable` diz se o botão "Desfazer" deve aparecer. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/changes">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!q.success) throw new AdminHttpError(400, "Filtros inválidos.");
    const { resource, action, from, to, limit, cursor } = q.data;
    const rows = await prisma.adminChange.findMany({
      where: {
        connectionId: conn.id,
        ...(resource ? { resource } : {}),
        ...(action ? { action } : {}),
        ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { user: { select: { name: true, email: true } } },
    });
    const page = rows.slice(0, limit);
    return adminJson({
      changes: page.map((c) => ({
        id: c.id, resource: c.resource, resourceLabel: getResource(c.resource)?.label ?? c.resource, resourceId: c.resourceId,
        action: c.action, status: c.status, error: c.error, createdAt: c.createdAt.toISOString(),
        author: c.user.name ?? c.user.email ?? "—",
        before: c.before, after: c.after,
        undo: (() => { const p = planUndo(c as never); return p.ok ? { possible: true, warning: "warning" in p ? p.warning : null } : { possible: false, reason: p.reason }; })(),
      })),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    });
  } catch (err) {
    return adminError(err);
  }
}
