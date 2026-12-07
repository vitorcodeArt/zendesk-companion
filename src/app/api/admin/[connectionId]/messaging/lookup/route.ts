import { NextRequest } from "next/server";
import { AdminHttpError } from "@/lib/admin/errors";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { sunshineErrorResponse } from "@/lib/sunshine/http";
import { conversationDetail, sunshineAuth, userDetail } from "@/lib/sunshine/server";

/** GET ?conversation=<id> ou ?user=<id | externalId>. Só leitura; nada é guardado. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/messaging/lookup">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const auth = await sunshineAuth(conn);
    if (!auth) throw new AdminHttpError(409, "Sunshine Conversations não está configurada nesta instância.");
    const q = req.nextUrl.searchParams;
    const conversation = q.get("conversation");
    const user = q.get("user");
    if (conversation) return adminJson(await conversationDetail(auth, conversation));
    if (user) return adminJson(await userDetail(auth, user));
    throw new AdminHttpError(400, "Informe a conversa ou o usuário.");
  } catch (err) {
    return sunshineErrorResponse(err) ?? adminError(err);
  }
}
