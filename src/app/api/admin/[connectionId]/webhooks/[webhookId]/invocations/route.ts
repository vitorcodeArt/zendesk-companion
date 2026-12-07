import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson, idParam } from "@/lib/admin/http";
import { listInvocations } from "@/lib/admin/webhooks";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/webhooks/[webhookId]/invocations">) {
  try {
    const { connectionId, webhookId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson({ invocations: await listInvocations(conn, idParam.parse(webhookId)) });
  } catch (err) {
    return adminError(err);
  }
}
