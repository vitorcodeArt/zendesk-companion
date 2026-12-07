import { NextRequest } from "next/server";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { diffSnapshots } from "@/lib/admin/snapshot";
import { loadSnapshot } from "@/lib/admin/snapshot-store";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/snapshots/diff">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const sp = req.nextUrl.searchParams;
    const [a, b] = await Promise.all([loadSnapshot(conn.id, sp.get("a") ?? ""), loadSnapshot(conn.id, sp.get("b") ?? "")]);
    return adminJson({ from: a.takenAt, to: b.takenAt, resources: diffSnapshots(a, b) });
  } catch (err) {
    return adminError(err);
  }
}
