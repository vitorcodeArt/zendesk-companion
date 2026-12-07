import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { sunshineErrorResponse } from "@/lib/sunshine/http";
import { overview, sunshineAuth } from "@/lib/sunshine/server";

/** Canais, switchboard e webhooks da Sunshine. Só leitura. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/messaging">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const auth = await sunshineAuth(conn);
    return adminJson(auth ? { configured: true, ...(await overview(auth)) } : { configured: false });
  } catch (err) {
    return sunshineErrorResponse(err) ?? adminError(err);
  }
}
