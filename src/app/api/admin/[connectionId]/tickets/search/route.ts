import { NextRequest } from "next/server";
import { searchTickets } from "@/lib/admin/bulk";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";

/** Prévia do lote de tags: quantos tickets a busca atinge e uma amostra. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/tickets/search">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const query = req.nextUrl.searchParams.get("query")?.trim() ?? "";
    if (!query || query.length > 500) throw new AdminHttpError(400, "Informe uma busca (ex.: status:open group:Suporte).");
    return adminJson(await searchTickets(conn, query));
  } catch (err) {
    return adminError(err);
  }
}
