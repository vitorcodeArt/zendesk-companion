"use server";

import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { postReply, type SendResult } from "@/lib/tickets/actions";

const idSchema = z.string().min(1).max(100);
const bodySchema = z.string().trim().max(10_000, "Resposta longa demais (máx. 10.000 caracteres)");

/**
 * Aprova um rascunho do Claude: publica o texto (possivelmente editado) como comentário público ou nota interna e marca como SENT.
 * Só deve ser chamada após confirmação explícita na UI. Só age em rascunhos PENDING de conexões do próprio usuário.
 */
export async function sendDraft(raw: {
  draftId: string; body: string; html?: string; uploads?: string[]; isPublic?: boolean;
}): Promise<SendResult> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(raw.draftId);
  const body = bodySchema.safeParse(raw.body);
  if (!id.success) return { ok: false, error: "Rascunho inválido" };
  if (!body.success) return { ok: false, error: body.error.issues[0]?.message ?? "Dados inválidos" };

  if (!body.data && raw.html === undefined) return { ok: false, error: "A resposta está vazia" };

  const draft = await prisma.ticketDraft.findFirst({
    where: { id: id.data, status: "PENDING", connection: { userId } },
    select: { id: true, connectionId: true, ticketId: true },
  });
  if (!draft) return { ok: false, error: "Rascunho não encontrado ou já tratado." };

  const sent = await postReply({
    connectionId: draft.connectionId, ticketId: draft.ticketId, body: body.data,
    html: raw.html, uploads: raw.uploads, isPublic: raw.isPublic,
  });
  if (!sent.ok) return sent; // continua PENDING: o usuário pode tentar de novo

  // updateMany + status PENDING: um segundo clique/aba não marca duas vezes
  await prisma.ticketDraft.updateMany({
    where: { id: draft.id, status: "PENDING" },
    data: { status: "SENT", sentAt: new Date(), body: body.data },
  });
  return { ok: true };
}

export async function discardDraft(draftId: string): Promise<SendResult> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(draftId);
  if (!id.success) return { ok: false, error: "Rascunho inválido" };
  const r = await prisma.ticketDraft.updateMany({
    where: { id: id.data, status: "PENDING", connection: { userId } },
    data: { status: "DISCARDED" },
  });
  return r.count === 1 ? { ok: true } : { ok: false, error: "Rascunho não encontrado ou já tratado." };
}
