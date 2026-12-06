import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson, idParam } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";
import { previewUndo, undoChange } from "@/lib/admin/write";

type Ctx = RouteContext<"/api/admin/[connectionId]/changes/[changeId]/undo">;

/** Prévia: plano + estado atual + alvo, para o ConfirmChangeDialog mostrar o diff. */
export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { connectionId, changeId } = await ctx.params;
    if (!idParam.safeParse(changeId).success) throw new AdminHttpError(400, "id inválido.");
    const { conn } = await adminContext(connectionId);
    return adminJson(await previewUndo(conn, changeId));
  } catch (err) {
    return adminError(err);
  }
}

export async function POST(_req: NextRequest, ctx: Ctx) {
  try {
    const { connectionId, changeId } = await ctx.params;
    if (!idParam.safeParse(changeId).success) throw new AdminHttpError(400, "id inválido.");
    const { conn, userId } = await adminContext(connectionId, { write: true });
    return adminJson(await undoChange({ conn, userId }, changeId));
  } catch (err) {
    return adminError(err);
  }
}
