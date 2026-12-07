"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";

export type LinkResult = { ok: true } | { ok: false; error: string };

const owned = (userId: string, id: string) =>
  prisma.zendeskConnection.findFirst({ where: { id, userId, confirmedAt: { not: null } }, select: { id: true } });

export async function setWorkConnection(connectionId: string | null): Promise<LinkResult> {
  const userId = await requireUserId();
  if (connectionId !== null && !(await owned(userId, String(connectionId)))) return { ok: false, error: "Conexão não encontrada." };
  await prisma.userSettings.upsert({
    where: { userId }, create: { userId, workConnectionId: connectionId }, update: { workConnectionId: connectionId },
  });
  revalidatePath("/settings");
  return { ok: true };
}

const link = z.object({
  sourceConnectionId: z.string().min(1).max(100),
  organizationId: z.string().regex(/^\d{1,20}$/),
  organizationName: z.string().trim().min(1).max(300),
  targetConnectionId: z.string().min(1).max(100),
});

export async function linkOrganization(raw: z.input<typeof link>): Promise<LinkResult> {
  const userId = await requireUserId();
  const parsed = link.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { sourceConnectionId, organizationId, organizationName, targetConnectionId } = parsed.data;
  if (sourceConnectionId === targetConnectionId) return { ok: false, error: "Escolha a instância do cliente, não a própria." };
  if (!(await owned(userId, sourceConnectionId)) || !(await owned(userId, targetConnectionId))) return { ok: false, error: "Conexão não encontrada." };
  await prisma.orgLink.upsert({
    where: { sourceConnectionId_organizationId: { sourceConnectionId, organizationId } },
    create: { sourceConnectionId, organizationId, organizationName, targetConnectionId },
    update: { organizationName, targetConnectionId },
  });
  return { ok: true };
}

export async function unlinkOrganization(linkId: string): Promise<LinkResult> {
  const userId = await requireUserId();
  const r = await prisma.orgLink.deleteMany({ where: { id: String(linkId), source: { userId } } });
  return r.count === 1 ? { ok: true } : { ok: false, error: "Vínculo não encontrado." };
}
