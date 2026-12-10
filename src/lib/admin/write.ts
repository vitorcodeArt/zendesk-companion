import type { ZendeskConnection } from "@/generated/prisma/client";
import type { AdminAction } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { REPORT, applyTriggerLayout, bulkOperation, createItem, deleteItem, listAll, reorderItems, showItem, updateItem, writablePayload, type JobStatus, type TriggerLayout } from "./api";
import { recordChange } from "./changes";
import { AdminHttpError, toAdminError } from "./errors";
import { getResource, type ResourceDef } from "./resources";
import { planUndo, type UndoPlan } from "./undo";
import type { ReportLine } from "./composite";
import { createUsers, updateTicketTags } from "./bulk";
import type { ImportUser } from "./user-import";
import { sendWebhookTest } from "./webhooks";
import { runTest, type OnProgress, type TestInput, type TestResult } from "./trigger-test";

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
  op: () => Promise<{ after: unknown; result: T; resourceId?: string | null; error?: string }>,
): Promise<T> {
  let before: unknown = null;
  try {
    before = await getBefore();
    const r = await op();
    await recordChange({
      connectionId: ctx.conn.id, userId: ctx.userId, resource: def.key, resourceId: r.resourceId ?? resourceId,
      action, before, after: r.after, status: "SUCCESS", error: r.error,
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

/** Tira o relatório do item (não vai no "after") e resume as falhas parciais para o histórico. */
function split(item: Json) {
  const { [REPORT]: report, ...after } = item;
  const failed = ((report as ReportLine[] | undefined) ?? []).filter((r) => !r.success);
  return { after, error: failed.length ? failed.map((f) => `${f.label}: ${f.error}`).join(" · ").slice(0, 1000) : undefined };
}

export async function createResource(ctx: WriteCtx, key: string, payload: Json): Promise<Json> {
  const def = writable(readyResource(key));
  return tracked(ctx, def, "CREATE", null, async () => null, async () => {
    const created = await createItem(ctx.conn, def, writablePayload(payload));
    return { ...split(created), result: created, resourceId: created[def.idKey] != null ? String(created[def.idKey]) : null };
  });
}

export async function updateResource(ctx: WriteCtx, key: string, id: string, payload: Json): Promise<Json> {
  const def = writable(readyResource(key));
  return tracked(ctx, def, "UPDATE", id, () => showItem(ctx.conn, def, id), async () => {
    const updated = await updateItem(ctx.conn, def, id, writablePayload(payload));
    return { ...split(updated), result: updated };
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
    async () => ({ ids: await currentOrder(ctx.conn, def) }),
    async () => {
      await reorderItems(ctx.conn, def, ids);
      return { after: { ids: ids.map((i) => (/^\d+$/.test(i) ? Number(i) : i)) }, result: undefined };
    },
  );
}

async function currentOrder(conn: ZendeskConnection, def: ResourceDef) {
  const { items } = await listAll(conn, def);
  const scope = def.endpoints.reorder?.activeOnly ? items.filter((i) => i.active !== false) : items;
  // as filas informam a posição em `order`, e a lista não vem necessariamente nessa ordem
  return [...scope].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0)).map((i) => i[def.idKey]);
}

/** Posições atuais apenas dos itens que o novo layout vai tocar. */
async function currentLayout(conn: ZendeskConnection, next: TriggerLayout): Promise<TriggerLayout> {
  const [categories, triggers] = await Promise.all([listAll(conn, readyResource("trigger-categories")), listAll(conn, readyResource("triggers"))]);
  const cat = new Set(next.categories.map((c) => c.id));
  const trg = new Set(next.triggers.map((t) => t.id));
  return {
    categories: categories.items.filter((c) => cat.has(String(c.id))).map((c) => ({ id: String(c.id), position: Number(c.position) })),
    triggers: triggers.items.filter((t) => trg.has(String(t.id))).map((t) => ({ id: String(t.id), position: Number(t.position), category_id: String(t.category_id) })),
  };
}

export async function layoutTriggers(ctx: WriteCtx, layout: TriggerLayout): Promise<void> {
  const def = readyResource("triggers");
  await tracked(ctx, def, "REORDER", null, () => currentLayout(ctx.conn, layout), async () => {
    await applyTriggerLayout(ctx.conn, layout);
    return { after: layout, result: undefined };
  });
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
  else if (plan.kind === "layout") {
    current = await currentLayout(conn, plan.layout);
    target = plan.layout;
  } else {
    current = { ids: await currentOrder(conn, def) };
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
    case "layout": await layoutTriggers(ctx, plan.layout); break;
    case "reorder": await reorderResource(ctx, change.resource, plan.ids.map(String)); break;
  }
  return { plan };
}

// --- Lotes sem recurso genérico (tags em tickets, criação de usuários) ----------

async function chunked<T, R>(items: T[], size: number, run: (chunk: T[]) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(await run(items.slice(i, i + size)));
  return out;
}

export async function bulkTagTickets(
  ctx: WriteCtx, input: { op: "add" | "remove"; tags: string[]; ids: string[]; query: string },
): Promise<{ jobs: string[] }> {
  const def = readyResource("tags");
  return tracked(ctx, def, "BULK", null, async () => input, async () => {
    const jobs = await chunked(input.ids, 100, (ids) => updateTicketTags(ctx.conn, input.op, input.tags, ids));
    return { after: { op: input.op, tags: input.tags, tickets: input.ids.length, jobs }, result: { jobs } };
  });
}

export type ImportResult = { jobs: string[]; results: { email: string; success: boolean; status: string }[] };

export async function importUsers(ctx: WriteCtx, users: ImportUser[]): Promise<ImportResult> {
  const def = readyResource("users");
  return tracked(ctx, def, "BULK", null, async () => null, async () => {
    const result = await createUsers(ctx.conn, users);
    const failed = result.results.filter((r) => !r.success).length;
    return {
      after: { op: "create", users: users.map((u) => ({ name: u.name, email: u.email, role: u.role })), ...result },
      error: failed ? `${failed} usuário(s) não foram criados.` : undefined,
      result,
    };
  });
}

// --- Webhooks ------------------------------------------------------------------

export type WebhookTest = { status: number | null; body: string };

/** Dispara uma chamada de teste ao endpoint do webhook (efeito externo: confirmada e registrada). */
export async function testWebhook(ctx: WriteCtx, id: string, payload: string): Promise<WebhookTest> {
  const def = readyResource("webhooks");
  return tracked(ctx, def, "TEST", id, async () => null, async () => {
    const result = await sendWebhookTest(ctx.conn, id, payload);
    return { after: { status: result.status }, result };
  });
}

// --- Teste de gatilho ----------------------------------------------------------

/** Teste real numa cópia temporária (grava na instância: confirmado na tela e registrado). */
export async function testTrigger(ctx: WriteCtx, input: TestInput, onProgress?: OnProgress): Promise<TestResult> {
  const def = writable(readyResource("triggers"));
  return tracked(ctx, def, "TEST", null, async () => null, async () => {
    const { result, plan } = await runTest(ctx.conn, input, onProgress);
    const error = [result.error, result.leftovers.length ? `Não foi possível apagar: ${result.leftovers.join(", ")}` : null].filter(Boolean).join(" · ");
    return {
      after: { title: plan.trigger.title, tag: result.tag, ticket: result.ticketId, ticketKept: result.ticketKept, fired: result.fired },
      result,
      error: error || undefined,
    };
  });
}
