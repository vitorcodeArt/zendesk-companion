import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { MAX_IMPORT } from "@/lib/admin/user-import";
import { importUsers } from "@/lib/admin/write";

// `strict`: qualquer chave extra (como password) é recusada
const user = z.strictObject({
  name: z.string().min(1).max(255),
  email: z.string().email().max(255),
  role: z.enum(["end-user", "agent", "admin"]),
  organization_id: z.number().int().positive().optional(),
  external_id: z.string().max(255).optional(),
  tags: z.array(z.string().max(255)).max(50).optional(),
});
const body = z.object({ users: z.array(user).min(1).max(MAX_IMPORT) });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/users/import">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { users } = await readBody(req, body);
    return adminJson(await importUsers({ conn, userId }, users));
  } catch (err) {
    return adminError(err);
  }
}
