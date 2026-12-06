import { NextRequest } from "next/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";

/** Mostra como o ticket ficaria. O GET .../apply da Zendesk só calcula, não aplica nada. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/macros/[id]/apply">) {
  try {
    const { connectionId, id } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const ticket = req.nextUrl.searchParams.get("ticket") ?? "";
    if (!/^\d+$/.test(id) || !/^\d+$/.test(ticket)) throw new AdminHttpError(400, "Informe o número do ticket.");
    const res = await zendeskJson<{ result?: unknown }>(conn, `/api/v2/tickets/${ticket}/macros/${id}/apply`);
    return adminJson({ result: res.result ?? null });
  } catch (err) {
    return adminError(err);
  }
}
