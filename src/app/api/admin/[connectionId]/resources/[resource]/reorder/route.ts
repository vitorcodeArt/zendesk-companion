import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { reorderResource } from "@/lib/admin/write";

const body = z.object({ ids: z.array(z.string().regex(/^\d+$/)).min(2).max(1000) });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/resources/[resource]/reorder">) {
  try {
    const { connectionId, resource } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { ids } = await readBody(req, body);
    await reorderResource({ conn, userId }, resource, ids);
    return adminJson({ ok: true });
  } catch (err) {
    return adminError(err);
  }
}
