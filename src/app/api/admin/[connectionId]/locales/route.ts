import { NextRequest } from "next/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/locales">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const body = await zendeskJson<{ locales: { id: number; locale: string; name: string }[] }>(conn, "/api/v2/locales");
    return adminJson({ locales: body.locales.map((l) => ({ id: l.id, locale: l.locale, name: l.name })) });
  } catch (err) {
    return adminError(err);
  }
}
