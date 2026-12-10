import { writablePayload } from "./payload";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError } from "./errors";
import { toWriteShape } from "./rules/shape";
import { COMPOSITES } from "./composite";
import { isFieldResource } from "./fields";
import { maskItem, unmaskPayload } from "./mask";

/** Chave (temporária) com o resultado por item das associações. */
export const REPORT = "membership_report";
import { ZendeskApiError } from "@/lib/zendesk/errors";
import { resourcePath, type ResourceDef } from "./resources";

// Cliente do motor genérico: reaproveita zendeskFetch (retry em 429 com Retry-After, refresh OAuth,
// bloqueio de host externo); é o equivalente do "zdFetch" da especificação.

export const MAX_LIST_PAGES = 5; // até ~500 itens por recurso

type Json = Record<string, unknown>;

/** Lista até MAX_LIST_PAGES páginas (offset via next_page, ou cursor via links.next). */
export async function listAll(conn: ZendeskConnection, def: ResourceDef, maxPages = MAX_LIST_PAGES): Promise<{ items: Json[]; truncated: boolean }> {
  const items: Json[] = [];
  let next: string | null = def.endpoints.list;
  let pages = 0;
  while (next && pages < maxPages) {
    let body: Json;
    try {
      body = await zendeskJson<Json>(conn, next);
    } catch (err) {
      const unsupported = err instanceof ZendeskApiError && [400, 403, 422].includes(err.status);
      if (pages > 0 || !unsupported || !def.listFallback) throw err;
      body = await zendeskJson<Json>(conn, def.listFallback);
    }
    items.push(...((body[def.collection] as Json[] | undefined) ?? []).map((i) => maskItem(def.key, i)));
    pages++;
    if (def.paginate === "cursor") {
      const meta = body.meta as { has_more?: boolean } | undefined;
      const links = body.links as { next?: string } | undefined;
      next = meta?.has_more && links?.next ? links.next : null;
    } else {
      next = (body.next_page as string | null | undefined) ?? null;
    }
  }
  return { items, truncated: next !== null };
}

export async function showItem(conn: ZendeskConnection, def: ResourceDef, id: string): Promise<Json> {
  if (!def.endpoints.show) throw new AdminHttpError(405, "Este recurso não permite consultar um item.");
  const body = await zendeskJson<Json>(conn, resourcePath(def, def.endpoints.show, id));
  const item = body[def.singular] as Json | undefined;
  if (!item) throw new AdminHttpError(502, "Resposta inesperada da Zendesk.");
  const composite = COMPOSITES[def.key];
  return composite ? { ...item, ...(await composite.read(conn, def, id, item)) } : maskItem(def.key, item);
}

export { writablePayload };

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Corpo do recurso: sem as partes que têm endpoints próprios. */
function body(def: ResourceDef, payload: Json, creating = false): Json {
  const composite = COMPOSITES[def.key];
  const parts = creating && composite?.createWithParts ? undefined : composite?.parts;
  const own = parts ? Object.fromEntries(Object.entries(payload).filter(([k]) => !parts.includes(k))) : payload;
  const shaped = toWriteShape(def.key, own);
  return def.key === "webhooks" ? unmaskPayload(shaped) : shaped;
}

/** Opções que já não existem (ex.: ao desfazer uma remoção) vão sem o id antigo, para serem recriadas. */
async function reviveOptions(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<Json> {
  const wanted = payload.custom_field_options;
  if (!isFieldResource(def.key) || !Array.isArray(wanted)) return payload;
  const current = await showItem(conn, def, id);
  const ids = new Set(((current.custom_field_options as Json[] | undefined) ?? []).map((o) => o.id));
  return {
    ...payload,
    custom_field_options: (wanted as Json[]).map((o) => (o.id === undefined || ids.has(o.id) ? o : Object.fromEntries(Object.entries(o).filter(([k]) => k !== "id")))),
  };
}

/** Depois de gravar um item composto: aplica as partes e devolve o documento completo (com o relatório por item). */
async function finish(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<Json> {
  const report = await COMPOSITES[def.key].apply(conn, def, id, payload);
  const failed = report.filter((r) => !r.success);
  if (failed.length && failed.length === report.length) throw new AdminHttpError(422, failed.map((f) => `${f.label}: ${f.error}`).slice(0, 5).join(" · "));
  const item = await showItem(conn, def, id);
  return report.length ? { ...item, [REPORT]: report } : item;
}

export async function createItem(conn: ZendeskConnection, def: ResourceDef, payload: Json): Promise<Json> {
  if (!def.endpoints.create) throw new AdminHttpError(405, "Este recurso não permite criar itens.");
  const res = await zendeskJson<Json>(conn, def.endpoints.create, jsonInit("POST", { [def.singular]: body(def, payload, true) }));
  const created = (res[def.singular] as Json) ?? res;
  return COMPOSITES[def.key] ? finish(conn, def, String(created[def.idKey]), payload) : maskItem(def.key, created);
}

export async function updateItem(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<Json> {
  if (!def.endpoints.update) throw new AdminHttpError(405, "Este recurso não permite editar itens.");
  const own = body(def, await reviveOptions(conn, def, id, payload));
  let updated: Json = {};
  // só as associações mudaram: não há o que gravar no próprio item
  if (Object.keys(own).length) {
    const url = resourcePath(def, def.endpoints.update, id);
    const init = jsonInit(def.updateMethod ?? "PUT", { [def.singular]: own });
    if (def.key === "webhooks") {
      // responde 204, sem corpo: relê o item
      await zendeskFetch(conn, url, init);
      updated = await showItem(conn, def, id);
    } else {
      const res = await zendeskJson<Json>(conn, url, init);
      updated = (res[def.singular] as Json) ?? res;
    }
  }
  return COMPOSITES[def.key] ? finish(conn, def, id, payload) : maskItem(def.key, updated);
}

export async function deleteItem(conn: ZendeskConnection, def: ResourceDef, id: string): Promise<void> {
  if (!def.endpoints.delete) throw new AdminHttpError(405, "Este recurso não permite excluir itens.");
  await zendeskFetch(conn, resourcePath(def, def.endpoints.delete, id), { method: "DELETE" });
}

export async function reorderItems(conn: ZendeskConnection, def: ResourceDef, ids: (string | number)[]): Promise<void> {
  const r = def.endpoints.reorder;
  if (!r) throw new AdminHttpError(405, "Este recurso não permite reordenar.");
  // ids da Zendesk são numéricos, exceto nos SLAs de grupo e nas filas (ULID)
  const typed = ids.map((i) => (/^\d+$/.test(String(i)) ? Number(i) : i));
  if (!r.positions) {
    await zendeskFetch(conn, r.path, jsonInit(r.method ?? "PUT", { [r.bodyKey!]: typed }));
    return;
  }
  const rows = typed.map((id, i) => ({ id, position: i + 1 }));
  for (let i = 0; i < rows.length; i += 100) {
    await zendeskFetch(conn, r.path, jsonInit("PUT", { [def.collection]: rows.slice(i, i + 100) }));
  }
}

export type TriggerLayout = {
  categories: { id: string; position: number }[];
  triggers: { id: string; position: number; category_id: string }[];
};

/** Reordena categorias e gatilhos e move gatilhos entre categorias (único lote documentado para isso). */
export async function applyTriggerLayout(conn: ZendeskConnection, layout: TriggerLayout): Promise<void> {
  await zendeskFetch(conn, "/api/v2/trigger_categories/jobs", jsonInit("POST", {
    job: { action: "patch", items: { trigger_categories: layout.categories, triggers: layout.triggers } },
  }));
}

export type JobStatus = {
  id: string;
  status: "queued" | "working" | "failed" | "completed" | "killed";
  total: number | null;
  progress: number | null;
  message: string | null;
  results: JobResult[];
};
export type JobResult = { id: string | null; success: boolean; status: string };

export function parseJob(body: Json): JobStatus | null {
  const j = body.job_status as Json | undefined;
  if (!j || typeof j.id !== "string") return null;
  return {
    id: j.id,
    status: (j.status as JobStatus["status"]) ?? "queued",
    total: typeof j.total === "number" ? j.total : null,
    progress: typeof j.progress === "number" ? j.progress : null,
    message: typeof j.message === "string" ? j.message : null,
    results: (Array.isArray(j.results) ? (j.results as Json[]) : []).map((r) => ({
      id: r.id == null ? null : String(r.id),
      success: r.success === true || (r.success === undefined && !r.error && !r.errors),
      status: String(r.details ?? r.error ?? r.errors ?? r.status ?? r.action ?? ""),
    })),
  };
}

export async function getJob(conn: ZendeskConnection, jobId: string): Promise<JobStatus> {
  if (!/^[A-Za-z0-9]+$/.test(jobId)) throw new AdminHttpError(400, "Job inválido.");
  const job = parseJob(await zendeskJson<Json>(conn, `/api/v2/job_statuses/${jobId}.json`));
  if (!job) throw new AdminHttpError(502, "Resposta inesperada da Zendesk.");
  return job;
}

/** Operação em lote. Devolve o job quando a Zendesk responde com job_status (o client faz o polling). */
export async function bulkOperation(
  conn: ZendeskConnection,
  def: ResourceDef,
  op: "activate" | "deactivate" | "delete",
  ids: string[],
): Promise<{ job: JobStatus | null; response: Json | null }> {
  if (op === "delete") {
    if (!def.endpoints.bulkDelete) throw new AdminHttpError(405, "Este recurso não permite excluir em lote.");
    const res = await zendeskFetch(conn, `${def.endpoints.bulkDelete}?ids=${ids.map(encodeURIComponent).join(",")}`, { method: "DELETE" });
    const body = (await res.json().catch(() => ({}))) as Json;
    return { job: parseJob(body), response: body };
  }
  if (!def.endpoints.bulkUpdate || !def.active) throw new AdminHttpError(405, "Este recurso não permite ativar/desativar em lote.");
  const value = op === "activate" ? def.active.on : def.active.off;
  const body = await zendeskJson<Json>(
    conn,
    def.endpoints.bulkUpdate,
    jsonInit("PUT", { [def.collection]: ids.map((id) => ({ id: Number(id), [def.active!.key]: value })) }),
  );
  return { job: parseJob(body), response: body };
}
