"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { sunshineGet, SunshineError } from "./client";

export type SunshineResult = { ok: true; appName: string | null } | { ok: false; error: string };

const input = z.object({
  connectionId: z.string().min(1).max(100),
  appId: z.string().trim().regex(/^[A-Za-z0-9]{8,64}$/, "App ID inválido"),
  keyId: z.string().trim().regex(/^[A-Za-z0-9_-]{5,100}$/, "Key ID inválido"),
  secret: z.string().trim().min(10, "Informe o Secret").max(500),
});

/** Testa a chave lendo o app e só então guarda (Secret criptografado). */
export async function saveSunshine(raw: z.input<typeof input>): Promise<SunshineResult> {
  const userId = await requireUserId();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { connectionId, appId, keyId, secret } = parsed.data;
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId, confirmedAt: { not: null } } });
  if (!conn) return { ok: false, error: "Conexão não encontrada" };

  let appName: string | null = null;
  try {
    const r = await sunshineGet<{ app?: { displayName?: unknown } }>({ subdomain: conn.subdomain, appId, keyId, secret });
    appName = typeof r.app?.displayName === "string" ? r.app.displayName : null;
  } catch (err) {
    if (err instanceof SunshineError) return { ok: false, error: err.message };
    return { ok: false, error: "Erro inesperado ao testar a chave." };
  }
  const data = { appId, keyId, secretEnc: encrypt(secret), appName };
  await prisma.sunshineConfig.upsert({ where: { connectionId }, create: { connectionId, ...data }, update: data });
  revalidatePath("/settings");
  return { ok: true, appName };
}

export async function removeSunshine(connectionId: string): Promise<void> {
  const userId = await requireUserId();
  await prisma.sunshineConfig.deleteMany({ where: { connectionId: String(connectionId), connection: { userId } } });
  revalidatePath("/settings");
}
