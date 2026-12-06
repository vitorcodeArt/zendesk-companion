import { NextRequest } from "next/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

/** Fusos aceitos pela Zendesk (para as agendas). Se a conta não responder, o campo vira texto livre. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/time-zones">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const res = await zendeskJson<{ time_zones?: { name: string; formatted_offset?: string }[] }>(conn, "/api/v2/time_zones").catch(() => null);
    return adminJson({ timeZones: (res?.time_zones ?? []).map((t) => ({ name: t.name, offset: t.formatted_offset ?? "" })) });
  } catch (err) {
    return adminError(err);
  }
}
