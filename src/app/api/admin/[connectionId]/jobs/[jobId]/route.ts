import { NextRequest } from "next/server";
import { getJob } from "@/lib/admin/api";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/jobs/[jobId]">) {
  try {
    const { connectionId, jobId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    return adminJson({ job: await getJob(conn, jobId) });
  } catch (err) {
    return adminError(err);
  }
}
