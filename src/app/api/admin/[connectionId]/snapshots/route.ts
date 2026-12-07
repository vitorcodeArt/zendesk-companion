import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AdminHttpError } from "@/lib/admin/errors";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { summarize, takeSnapshot } from "@/lib/admin/snapshot";
import type { Prisma } from "@/generated/prisma/client";

export const maxDuration = 60;
const MIN_INTERVAL_MS = 30_000;

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/snapshots">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const rows = await prisma.adminSnapshot.findMany({
      where: { connectionId: conn.id }, orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, createdAt: true, summary: true },
    });
    return adminJson({ snapshots: rows });
  } catch (err) {
    return adminError(err);
  }
}

/** Lê a configuração na Zendesk e guarda no nosso banco. Não altera nada na Zendesk. */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/snapshots">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: false /* leitura */ });
    const recent = await prisma.adminSnapshot.count({ where: { connectionId: conn.id, createdAt: { gt: new Date(Date.now() - MIN_INTERVAL_MS) } } });
    if (recent) throw new AdminHttpError(429, "Um backup acabou de ser feito. Aguarde alguns segundos.");
    const data = await takeSnapshot(conn);
    const row = await prisma.adminSnapshot.create({
      data: { connectionId: conn.id, userId, data: data as unknown as Prisma.InputJsonValue, summary: summarize(data) },
      select: { id: true, createdAt: true, summary: true },
    });
    return adminJson({ snapshot: row }, 201);
  } catch (err) {
    return adminError(err);
  }
}
