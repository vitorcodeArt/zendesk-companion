import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, idParam, readBody } from "@/lib/admin/http";
import { layoutTriggers } from "@/lib/admin/write";

const position = z.number().int().min(0).max(100_000);
const body = z.object({
  categories: z.array(z.object({ id: idParam, position })).max(500),
  triggers: z.array(z.object({ id: idParam, position, category_id: idParam })).max(1000),
});

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/trigger-layout">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    await layoutTriggers({ conn, userId }, await readBody(req, body));
    return adminJson({ ok: true });
  } catch (err) {
    return adminError(err);
  }
}
