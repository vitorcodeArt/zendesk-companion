import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, idParam, readBody } from "@/lib/admin/http";
import { testWebhook } from "@/lib/admin/write";

const body = z.object({ payload: z.string().max(10_000) });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/webhooks/[webhookId]/test">) {
  try {
    const { connectionId, webhookId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { payload } = await readBody(req, body);
    return adminJson(await testWebhook({ conn, userId }, idParam.parse(webhookId), payload));
  } catch (err) {
    return adminError(err);
  }
}
