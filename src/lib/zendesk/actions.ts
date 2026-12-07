"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiTokenInputSchema } from "./validation";
import { zendeskPaginate } from "./client";
import {
  InvalidCredentialsError,
  upsertApiTokenConnection,
  verifyApiToken,
} from "./connection-service";
import { logError } from "./sanitize";

export type ConnectResult =
  /** `existingId`: instância que já estava conectada (não há passo "É você?" pela frente). */
  | { ok: true; existingId?: string }
  | { ok: false; error: string; needsConfirmation?: boolean };

export async function connectWithApiToken(
  input: { subdomain: string; email: string; token: string; admin?: boolean },
  opts: { replaceOAuth?: boolean } = {},
): Promise<ConnectResult> {
  const userId = await requireUserId();
  const parsed = apiTokenInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }
  const { subdomain, email, token } = parsed.data;
  let existingId: string | undefined;
  try {
    const profile = await verifyApiToken(subdomain, email, token);
    const result = await upsertApiTokenConnection({
      userId, subdomain, email, token, profile, replaceOAuth: opts.replaceOAuth === true,
      isAdminConnection: input.admin === true,
    });
    if (result.status === "needs-confirmation") {
      return {
        ok: false,
        needsConfirmation: true,
        error: "Já existe uma conexão OAuth para essa instância. Deseja substituí-la?",
      };
    }
    if (result.confirmed) existingId = result.connectionId;
  } catch (err) {
    if (err instanceof InvalidCredentialsError) return { ok: false, error: err.message };
    logError("connectWithApiToken", err, [token]);
    return { ok: false, error: "Erro inesperado ao conectar. Tente novamente." };
  }
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true, existingId };
}

/** Apaga apenas a credencial/conexão local; não revoga o token na Zendesk. */
export async function disconnectConnection(connectionId: string): Promise<void> {
  const userId = await requireUserId();
  await prisma.zendeskConnection.deleteMany({ where: { id: connectionId, userId } });
  revalidatePath("/settings");
  revalidatePath("/dashboard");
}

/** Passo 2 do onboarding: "Sim, entrar no painel". */
export async function confirmConnection(connectionId: string): Promise<void> {
  const userId = await requireUserId();
  await prisma.zendeskConnection.updateMany({
    where: { id: connectionId, userId, confirmedAt: null },
    data: { confirmedAt: new Date() },
  });
  revalidatePath("/", "layout");
  redirect("/");
}

/** Passo 2 do onboarding: "Não sou eu". Só apaga conexões ainda não confirmadas. */
export async function discardPendingConnection(connectionId: string): Promise<void> {
  const userId = await requireUserId();
  await prisma.zendeskConnection.deleteMany({ where: { id: connectionId, userId, confirmedAt: null } });
  revalidatePath("/connect");
  redirect("/connect");
}

/** Importa as views ativas da Zendesk como TrackedView (até 20). Retorna quantas são novas. */
export async function importViews(connectionId: string): Promise<{ imported: number }> {
  const userId = await requireUserId();
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return { imported: 0 };
  const views = await zendeskPaginate<{ id: number; title: string }>(conn, "/api/v2/views/active.json", "views", 2);
  const res = await prisma.trackedView.createMany({
    data: views.slice(0, 20).map((v) => ({ connectionId: conn.id, zendeskViewId: String(v.id), title: v.title })),
    skipDuplicates: true,
  });
  return { imported: res.count };
}

/** Modo somente leitura da área admin: bloqueia qualquer escrita na instância. Só do próprio usuário. */
export async function setAdminReadOnly(connectionId: string, readOnly: boolean): Promise<{ ok: boolean }> {
  const userId = await requireUserId();
  const r = await prisma.zendeskConnection.updateMany({ where: { id: connectionId, userId }, data: { adminReadOnly: readOnly === true } });
  revalidatePath("/settings");
  return { ok: r.count === 1 };
}
