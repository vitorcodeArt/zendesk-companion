"use server";

import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Revoga uma autorização do Claude (o access e o refresh token deixam de valer). Só do próprio usuário. */
export async function revokeMcpAuthorization(id: string): Promise<{ ok: boolean }> {
  const userId = await requireUserId();
  const parsed = z.string().min(1).max(100).safeParse(id);
  if (!parsed.success) return { ok: false };
  const r = await prisma.mcpToken.updateMany({
    where: { id: parsed.data, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return { ok: r.count === 1 };
}
