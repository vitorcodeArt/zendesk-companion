import { NextRequest } from "next/server";
import { listAll } from "@/lib/admin/api";
import { adminContext, adminError, adminJson, payloadBody, readBody } from "@/lib/admin/http";
import { createResource, readyResource } from "@/lib/admin/write";

/** Lista o recurso (até ~500 itens; o filtro/ordenação/paginação da tabela é no client). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/resources/[resource]">) {
  try {
    const { connectionId, resource } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const def = readyResource(resource);
    const { items, truncated } = await listAll(conn, def);
    return adminJson({ items, truncated, fetchedAt: new Date().toISOString() });
  } catch (err) {
    return adminError(err);
  }
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/resources/[resource]">) {
  try {
    const { connectionId, resource } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { payload } = await readBody(req, payloadBody);
    return adminJson({ item: await createResource({ conn, userId }, resource, payload) }, 201);
  } catch (err) {
    return adminError(err);
  }
}
