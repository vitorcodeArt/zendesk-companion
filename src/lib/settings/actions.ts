"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

export type ActionResult = { ok: true } | { ok: false; error: string };

const rulesSchema = z
  .object({
    warnDays: z.coerce.number().int().min(1, "Mínimo 1 dia").max(30),
    criticalDays: z.coerce.number().int().min(2).max(60),
    businessDays: z.boolean(),
  })
  .refine((r) => r.criticalDays > r.warnDays, { message: "O limite crítico deve ser maior que o de atenção" });

export async function saveRules(input: { warnDays: number; criticalDays: number; businessDays: boolean }): Promise<ActionResult> {
  const userId = await requireUserId();
  const parsed = rulesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Valores inválidos" };
  await prisma.userSettings.upsert({
    where: { userId },
    create: { userId, ...parsed.data },
    update: parsed.data,
  });
  revalidatePath("/settings");
  return { ok: true };
}

/** Cadastra uma view pelo ID, validando-a (e pegando o título) na Zendesk. */
export async function addTrackedView(connectionId: string, viewId: string): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = viewId.trim();
  if (!/^\d{1,18}$/.test(id)) return { ok: false, error: "O ID da view deve ser numérico" };
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return { ok: false, error: "Conexão não encontrada" };
  try {
    const { view } = await zendeskJson<{ view: { title: string } }>(conn, `/api/v2/views/${id}.json`);
    const count = await prisma.trackedView.count({ where: { connectionId: conn.id } });
    await prisma.trackedView.upsert({
      where: { connectionId_zendeskViewId: { connectionId: conn.id, zendeskViewId: id } },
      create: { connectionId: conn.id, zendeskViewId: id, title: view.title, isDefault: count === 0 },
      update: { title: view.title },
    });
  } catch (err) {
    if (err instanceof ZendeskAuthError) return { ok: false, error: "Reconecte a instância para cadastrar views." };
    if (err instanceof ZendeskApiError && err.status === 404) return { ok: false, error: "View não encontrada nessa instância." };
    return { ok: false, error: "Não foi possível validar a view na Zendesk." };
  }
  revalidatePath("/settings");
  return { ok: true };
}

async function ownedView(userId: string, id: string) {
  const view = await prisma.trackedView.findFirst({ where: { id, connection: { userId } } });
  if (!view) throw new Error("View não encontrada");
  return view;
}

export async function setDefaultView(viewId: string): Promise<void> {
  const userId = await requireUserId();
  const view = await ownedView(userId, viewId);
  await prisma.$transaction([
    prisma.trackedView.updateMany({ where: { connectionId: view.connectionId }, data: { isDefault: false } }),
    prisma.trackedView.update({ where: { id: view.id }, data: { isDefault: true } }),
  ]);
  revalidatePath("/settings");
}

export async function removeTrackedView(viewId: string): Promise<void> {
  const userId = await requireUserId();
  const view = await ownedView(userId, viewId);
  await prisma.trackedView.delete({ where: { id: view.id } });
  if (view.isDefault) {
    const first = await prisma.trackedView.findFirst({ where: { connectionId: view.connectionId }, orderBy: { createdAt: "asc" } });
    if (first) await prisma.trackedView.update({ where: { id: first.id }, data: { isDefault: true } });
  }
  revalidatePath("/settings");
}
