import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { rejectProposal } from "@/lib/admin/proposals";

export async function POST(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/proposals/[proposalId]/reject">) {
  try {
    const { connectionId, proposalId } = await ctx.params;
    // só muda o status no nosso banco: nada é escrito na Zendesk
    const { conn } = await adminContext(connectionId, { write: false /* leitura */ });
    await rejectProposal(conn, proposalId);
    return adminJson({ ok: true });
  } catch (err) {
    return adminError(err);
  }
}
