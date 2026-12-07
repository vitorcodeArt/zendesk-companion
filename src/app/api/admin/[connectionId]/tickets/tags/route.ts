import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { bulkTagTickets } from "@/lib/admin/write";

const body = z.object({
  op: z.enum(["add", "remove"]),
  tags: z.array(z.string().min(1).max(255).regex(/^[^\s,]+$/, "tags não podem ter espaços ou vírgulas")).min(1).max(20),
  ids: z.array(z.string().regex(/^\d+$/)).min(1).max(1000),
  query: z.string().max(500),
});

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/tickets/tags">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    return adminJson(await bulkTagTickets({ conn, userId }, await readBody(req, body)));
  } catch (err) {
    return adminError(err);
  }
}
