import type { ZendeskConnection } from "@/generated/prisma/client";
import type { AdminAction } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { bulkOperation, createItem, deleteItem, listAll, reorderItems, showItem, updateItem, writablePayload, type JobStatus } from "./api";
import { recordChange } from "./changes";
import { AdminHttpError, toAdminError } from "./errors";
import { getResource, type ResourceDef } from "./resources";
import { planUndo, type UndoPlan } from "./undo";

type Json = Record<string, unknown>;
export type WriteCtx = { conn: ZendeskConnection; userId: string };

export function readyResource(key: string): ResourceDef {
  const def = getResource(key);
  if (!def || def.status !== "ready") throw new AdminHttpError(404, "Recurso não encontrado ou ainda não disponível.", "not_found");
  return def;
}
function writable(def: ResourceDef): ResourceDef {
  if (def.readOnly) throw new AdminHttpError(405, `${def.label} é somente leitura.`, "read_only_resource");
  return def;
}

/**
 * Executa uma escrita registrando o histórico: busca o "before" imediatamente antes, grava o "after" (resposta da API)
 * e, se falhar, registra FAILED com o motivo. Segredos são redigidos em recordChange.
 */
async function tracked<T>(
  ctx: WriteCtx,
  def: ResourceDef,
  action: AdminAction,
  resourceId: string | null,
  getBefore: () => Promise<unknown>,
  op: () => Promise<{ after: unknown; result: T; resourceId?: string | null }>,
): Promise<T> {
  let before: unknown = null;
  try {
    before = await getBefore();
    const r = await op();
    await recordChange({
      connectionId: ctx.conn.id, userId: ctx.userId, resource: def.key, resourceId: r.resourceId ?? resourceId,
      action, before, after: r.after, status: "SUCCESS",
    });
    return r.result;
  } catch (err) {
    await recordChange({
      connectionId: ctx.conn.id, userId: ctx.userId, resource: def.key, resourceId, action, before, after: null,
      status: "FAILED", error: toAdminError(err).message,
    }).catch(() => {});
    throw err;
  }
}

export async function createResource(ctx: WriteCtx, key: string, payload: Json): Promise<Json> {
  const def = writable(readyResource(key));
  return tracked(ctx, def, "CREATE", null, async () => null, async () => {
    const created = await createItem(ctx.conn, def, writablePayload(payload));
    return { after: created, result: created, resourceId: created[def.idKey] != null ? String(created[def.idKey]) : null };
  });
}

export async function updateResource(ctx: WriteCtx, key: string, id: string, payload: Json): Promise<Json> {
  const def = writable(readyResource(key));
  return tracked(ctx, def, "UPDATE", id, () => showItem(ctx.conn, def, id), async () => {
    const updated = await updateItem(ctx.conn, def, id, writablePayload(payload));
    return { after: updated, result: updated };
  });
}

export async function deleteResource(ctx: WriteCtx, key: string, id: string): Promise<void> {
  const def = writable(readyResource(key));
  await tracked(ctx, def, "DELETE", id, () => showItem(ctx.conn, def, id), async () => {
    await deleteItem(ctx.conn, def, id);
    return { after: null, result: undefined };
  });
}

export async function reorderResource(ctx: WriteCtx, key: string, ids: string[]): Promise<void> {
  const def = writable(readyResource(key));
  if (!def.endpoints.reorder) throw new AdminHttpError(405, `${def.label} não permite reordenar.`);
  await tracked(
    ctx, def, "REORDER", null,
    async () => ({ ids: (await listAll(ctx.conn, def)).items.map((i) => i[def.idKey]) }),
    async () => {
      await reorderItems(ctx.conn, def, ids);
      return { after: { ids: ids.map(Number) }, result: undefined };
    },
  );
}

export async function bulkResource(
  ctx: WriteCtx, key: string, op: "activate" | "deactivate" | "delete", ids: string[],
): Promise<{ job: JobStatus | null }> {
  const def = writable(readyResource(key));
  return tracked(
    ctx, def, "BULK", null,
    async () => {
      const set = new Set(ids);
      return { op, items: (await listAll(ctx.conn, def)).items.filter((i) => set.has(String(i[def.idKey]))) };
    },
    async () => {
      const { job, response } = await bulkOperation(ctx.conn, def, op, ids);
      return { after: { op, ids, job: job?.id ?? null, response: op === "delete" ? null : response }, result: { job } };
    },
  );
}

// --- Desfazer ------------------------------------------------------------------

export async function loadChange(conn: ZendeskConnection, changeId: string) {
  const change = await prisma.adminChange.findFirst({ where: { id: changeId, connectionId: conn.id } });
  if (!change) throw new AdminHttpError(404, "Alteração não encontrada.", "not_found");
  return change;
}

/** Prévia do desfazer: o plano e o estado atual (para o diff atual → alvo). */
export async function previewUndo(conn: ZendeskConnection, changeId: string) {
  const change = await loadChange(conn, changeId);
  const plan = planUndo(change as never);
  if (!plan.ok) return { plan, current: null as unknown, target: null as unknown };
  const def = readyResource(change.resource);
  let current: unknown = null;
  let target: unknown = null;
  if (plan.kind === "update") {
    current = await showItem(conn, def, plan.id).catch(() => null);
    target = plan.payload;
  } else if (plan.kind === "recreate") target = plan.payload;
  else if (plan.kind === "delete") current = await showItem(conn, def, plan.id).catch(() => null);
  else {
    current = { ids: (await listAll(conn, def)).items.map((i) => i[def.idKey]) };
    target = { ids: plan.ids };
  }
  return { plan, current, target };
}

export async function undoChange(ctx: WriteCtx, changeId: string): Promise<{ plan: Exclude<UndoPlan, { ok: false }> }> {
  const change = await loadChange(ctx.conn, changeId);
  const plan = planUndo(change as never);
  if (!plan.ok) throw new AdminHttpError(409, plan.reason, "not_undoable");
  switch (plan.kind) {
    case "update": await updateResource(ctx, change.resource, plan.id, plan.payload); break;
    case "recreate": await createResource(ctx, change.resource, plan.payload); break;
    case "delete": await deleteResource(ctx, change.resource, plan.id); break;
    case "reorder": await reorderResource(ctx, change.resource, plan.ids.map(String)); break;
  }
  return { plan };
}
