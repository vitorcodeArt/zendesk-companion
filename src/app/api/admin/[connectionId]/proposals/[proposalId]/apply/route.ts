import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { applyProposal } from "@/lib/admin/proposals";

export async function POST(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/proposals/[proposalId]/apply">) {
  try {
    const { connectionId, proposalId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    await applyProposal({ conn, userId }, proposalId);
    return adminJson({ ok: true });
  } catch (err) {
    return adminError(err);
  }
}
