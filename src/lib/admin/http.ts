import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requireAdminConnection } from "./access";
import { AdminHttpError, toAdminError } from "./errors";

const noStore = { "Cache-Control": "no-store" };

export const adminJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

export function adminError(err: unknown) {
  const e = toAdminError(err);
  if (e.status === 500) console.error(`[admin] erro inesperado: ${err instanceof Error ? err.name : "desconhecido"}`);
  return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: noStore });
}

/** Sessão + posse da conexão + papel admin (revalidado) [+ somente leitura/rate limit nas escritas]. */
export async function adminContext(connectionId: string, opts: { write?: boolean } = {}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new AdminHttpError(401, "Sessão expirada. Entre novamente.", "unauthorized");
  const conn = await requireAdminConnection(userId, connectionId, opts);
  return { userId, conn };
}

export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  const text = await req.text();
  if (text.length > 1_000_000) throw new AdminHttpError(413, "Corpo grande demais.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AdminHttpError(400, "JSON inválido.");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new AdminHttpError(400, r.error.issues[0] ? `${r.error.issues[0].path.join(".") || "corpo"}: ${r.error.issues[0].message}` : "Dados inválidos.");
  return r.data;
}

export const idParam = z.string().min(1).max(100).regex(/^[A-Za-z0-9._-]+$/, "id inválido");
export const payloadBody = z.object({ payload: z.record(z.string(), z.unknown()) });
