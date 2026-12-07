import { NextRequest } from "next/server";
import { z } from "zod";
import { canAskClaude, parsePastedProposals } from "@/lib/admin/ask";
import { AdminHttpError, toAdminError } from "@/lib/admin/errors";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { createProposal } from "@/lib/admin/proposals";
import { ticketConnection } from "@/lib/admin/ticket-ref";

const body = z.object({
  text: z.string().min(1).max(200_000),
  ticketId: z.string().regex(/^\d{1,12}$/).optional(),
  ticketInstance: z.string().regex(/^[a-z0-9-]{1,63}$/i).optional(),
});

/** Transforma a resposta colada do Claude em propostas pendentes. Nada é escrito na Zendesk. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/proposals/import">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: false /* leitura */ });
    const { text, ticketId, ticketInstance } = await readBody(req, body);
    const ticketSubdomain = ticketId ? (await ticketConnection(userId, conn, ticketInstance)).subdomain : undefined;
    const { proposals, error } = parsePastedProposals(text);
    if (error) throw new AdminHttpError(400, error);
    const results: { label: string; success: boolean; status?: string }[] = [];
    for (const p of proposals) {
      const label = `${p.action} ${p.resource}${p.id ? ` #${p.id}` : ""}`;
      try {
        if (!canAskClaude(p.resource)) throw new AdminHttpError(400, "Recurso não permitido.");
        await createProposal(conn, userId, { resource: p.resource, action: p.action, id: p.id ?? undefined, payload: p.payload ?? undefined, reason: p.reason, ticketId, ticketSubdomain });
        results.push({ label, success: true });
      } catch (err) {
        results.push({ label, success: false, status: toAdminError(err).message });
      }
    }
    return adminJson({ results }, 201);
  } catch (err) {
    return adminError(err);
  }
}
