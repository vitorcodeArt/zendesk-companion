import { NextRequest } from "next/server";
import { showItem } from "@/lib/admin/api";
import { adminContext, adminError, adminJson, idParam, payloadBody, readBody } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";
import { deleteResource, readyResource, updateResource } from "@/lib/admin/write";

type Ctx = RouteContext<"/api/admin/[connectionId]/resources/[resource]/[id]">;

async function params(ctx: Ctx) {
  const p = await ctx.params;
  const id = idParam.safeParse(p.id);
  if (!id.success) throw new AdminHttpError(400, "id inválido.");
  return { connectionId: p.connectionId, resource: p.resource, id: id.data };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { connectionId, resource, id } = await params(ctx);
    const { conn } = await adminContext(connectionId);
    return adminJson({ item: await showItem(conn, readyResource(resource), id) });
  } catch (err) {
    return adminError(err);
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const { connectionId, resource, id } = await params(ctx);
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const { payload } = await readBody(req, payloadBody);
    return adminJson({ item: await updateResource({ conn, userId }, resource, id, payload) });
  } catch (err) {
    return adminError(err);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { connectionId, resource, id } = await params(ctx);
    const { conn, userId } = await adminContext(connectionId, { write: true });
    await deleteResource({ conn, userId }, resource, id);
    return adminJson({ ok: true });
  } catch (err) {
    return adminError(err);
  }
}
