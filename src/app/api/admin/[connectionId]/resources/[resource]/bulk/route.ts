import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { bulkResource } from "@/lib/admin/write";

const body = z.object({
  op: z.enum(["activate", "deactivate", "delete"]),
  ids: z.array(z.string().regex(/^\d+$/)).min(1).max(100),
});

/** Ativar/desativar/excluir vários. Se a Zendesk devolver job_status, o client acompanha em /jobs/[jobId]. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/resources/[resource]/bulk">) {
  try {
    const { connectionId, resource } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { op, ids } = await readBody(req, body);
    return adminJson(await bulkResource({ conn, userId }, resource, op, ids));
  } catch (err) {
    return adminError(err);
  }
}
