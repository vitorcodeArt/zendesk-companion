import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { loadSnapshot } from "@/lib/admin/snapshot-store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/snapshots/[snapshotId]">) {
  try {
    const { connectionId, snapshotId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson(await loadSnapshot(conn.id, snapshotId));
  } catch (err) {
    return adminError(err);
  }
}
