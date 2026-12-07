import { NextRequest } from "next/server";
import { loadDefinitions } from "@/lib/admin/definitions-server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/definitions/[kind]">) {
  try {
    const { connectionId, kind } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson(await loadDefinitions(conn, kind));
  } catch (err) {
    return adminError(err);
  }
}
