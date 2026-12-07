import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { scenarioFromTicket } from "@/lib/admin/simulate-ticket";

/** Preenche a simulação de um gatilho/automação com um ticket existente. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/simulate">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson(await scenarioFromTicket(conn, req.nextUrl.searchParams.get("ticket") ?? ""));
  } catch (err) {
    return adminError(err);
  }
}
