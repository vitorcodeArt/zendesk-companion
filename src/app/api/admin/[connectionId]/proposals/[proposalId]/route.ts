import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { checkStale, loadProposal } from "@/lib/admin/proposals";

/** Antes de aplicar: o item ainda é o mesmo que o Claude leu? */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/proposals/[proposalId]">) {
  try {
    const { connectionId, proposalId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson({ stale: await checkStale(conn, await loadProposal(conn, proposalId)) });
  } catch (err) {
    return adminError(err);
  }
}
