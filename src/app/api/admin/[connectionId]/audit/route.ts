import { NextRequest } from "next/server";
import { z } from "zod";
import { zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError } from "@/lib/admin/errors";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

const query = z.object({
  actor_id: z.string().regex(/^-?\d+$/).optional(),
  source_type: z.string().max(60).regex(/^[a-z_/]+$/i).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: z.string().max(500).optional(),
});

/** Log de auditoria da Zendesk (somente leitura), filtrado na própria Zendesk. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/audit">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!q.success) throw new AdminHttpError(400, "Filtros inválidos.");
    const { actor_id, source_type, from, to, cursor } = q.data;
    const p = new URLSearchParams({ "page[size]": "50", sort: "-created_at" });
    if (actor_id) p.set("filter[actor_id]", actor_id);
    if (source_type) p.set("filter[source_type]", source_type);
    // a Zendesk exige o intervalo completo: início e fim
    if (from || to) {
      p.append("filter[created_at][]", (from ?? new Date(0)).toISOString());
      p.append("filter[created_at][]", (to ?? new Date()).toISOString());
    }
    if (cursor) p.set("page[after]", cursor);
    const body = await zendeskJson<{ audit_logs: Record<string, unknown>[]; meta?: { has_more?: boolean; after_cursor?: string } }>(conn, `/api/v2/audit_logs?${p}`);
    return adminJson({
      entries: body.audit_logs.map((e) => ({
        id: e.id, created_at: e.created_at, actor_id: e.actor_id, actor_name: e.actor_name, action: e.action,
        source_type: e.source_type, source_label: e.source_label, change_description: e.change_description,
      })),
      nextCursor: body.meta?.has_more ? (body.meta.after_cursor ?? null) : null,
    });
  } catch (err) {
    return adminError(err);
  }
}
