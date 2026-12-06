import { NextRequest } from "next/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";

/** Contagem de tickets de até 20 visualizações (limite da Zendesk). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/views/counts">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const ids = req.nextUrl.searchParams.get("ids") ?? "";
    if (!/^\d+(,\d+){0,19}$/.test(ids)) throw new AdminHttpError(400, "Informe de 1 a 20 ids.");
    const res = await zendeskJson<{ view_counts?: { view_id: number; value: number | null; pretty?: string }[] }>(conn, `/api/v2/views/count_many?ids=${ids}`);
    return adminJson({ counts: res.view_counts ?? [] });
  } catch (err) {
    return adminError(err);
  }
}
