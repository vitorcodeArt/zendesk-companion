import { NextRequest } from "next/server";
import { z } from "zod";
import { buildAdminPrompt } from "@/lib/admin/ask-prompt";
import { adminContext, adminError, adminJson, idParam, readBody } from "@/lib/admin/http";

const body = z.object({
  resource: z.string().max(50),
  id: idParam.optional(),
  request: z.string().trim().min(3, "descreva o que você quer").max(4000),
  ticketId: z.string().regex(/^\d{1,12}$/).optional(),
  ticketInstance: z.string().regex(/^[a-z0-9-]{1,63}$/i).optional(),
});

/** Monta o prompt para o claude.ai. Só lê a Zendesk. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/claude-prompt">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: false /* leitura */ });
    return adminJson({ prompt: await buildAdminPrompt(conn, userId, await readBody(req, body)) });
  } catch (err) {
    return adminError(err);
  }
}
