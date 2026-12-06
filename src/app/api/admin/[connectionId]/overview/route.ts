import { NextRequest } from "next/server";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { getResource } from "@/lib/admin/resources";

type Counted = { count?: number };

/** Total via `?per_page=1` (a listagem devolve `count`). Falhas viram null (cartão mostra "—"). */
async function count(conn: ZendeskConnection, path: string): Promise<number | null> {
  try {
    const sep = path.includes("?") ? "&" : "?";
    const body = await zendeskJson<Counted>(conn, `${path}${sep}per_page=1`);
    return typeof body.count === "number" ? body.count : null;
  } catch {
    return null;
  }
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/overview">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);

    const ruleCount = (path: string) => Promise.all([count(conn, `${path}?active=true`), count(conn, `${path}?active=false`)]);
    const [triggers, automations, macros, views, ticketFields, groups, agents, settings, recent] = await Promise.all([
      ruleCount("/api/v2/triggers"),
      ruleCount("/api/v2/automations"),
      ruleCount("/api/v2/macros"),
      ruleCount("/api/v2/views"),
      count(conn, "/api/v2/ticket_fields"),
      count(conn, "/api/v2/groups"),
      count(conn, "/api/v2/users?role[]=agent&role[]=admin"),
      zendeskJson<{ settings?: { active_features?: Record<string, boolean> } }>(conn, "/api/v2/account/settings.json").catch(() => null),
      prisma.adminChange.findMany({
        where: { connectionId: conn.id }, orderBy: { createdAt: "desc" }, take: 10,
        select: { id: true, resource: true, resourceId: true, action: true, status: true, createdAt: true, user: { select: { name: true, email: true } } },
      }),
    ]);

    const features = settings?.settings?.active_features;
    return adminJson({
      subdomain: conn.subdomain,
      adminCenterUrl: `https://${conn.subdomain}.zendesk.com/admin`,
      counts: {
        triggers: { active: triggers[0], inactive: triggers[1] },
        automations: { active: automations[0], inactive: automations[1] },
        macros: { active: macros[0], inactive: macros[1] },
        views: { active: views[0], inactive: views[1] },
        ticketFields, groups, agents,
      },
      features: features ? Object.entries(features).filter(([, on]) => on).map(([k]) => k).sort() : null,
      recent: recent.map((c) => ({
        id: c.id, resource: c.resource, resourceLabel: getResource(c.resource)?.label ?? c.resource, resourceId: c.resourceId,
        action: c.action, status: c.status, createdAt: c.createdAt.toISOString(), author: c.user.name ?? c.user.email ?? "—",
      })),
    });
  } catch (err) {
    return adminError(err);
  }
}
