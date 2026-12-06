import { writablePayload } from "./payload";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError } from "./errors";
import { toWriteShape } from "./rules/shape";
import { ZendeskApiError } from "@/lib/zendesk/errors";
import { resourcePath, type ResourceDef } from "./resources";

// Cliente do motor genérico: reaproveita zendeskFetch (retry em 429 com Retry-After, refresh OAuth,
// bloqueio de host externo); é o equivalente do "zdFetch" da especificação.

export const MAX_LIST_PAGES = 5; // até ~500 itens por recurso

type Json = Record<string, unknown>;

/** Lista até MAX_LIST_PAGES páginas (offset via next_page, ou cursor via links.next). */
export async function listAll(conn: ZendeskConnection, def: ResourceDef): Promise<{ items: Json[]; truncated: boolean }> {
  const items: Json[] = [];
  let next: string | null = def.endpoints.list;
  let pages = 0;
  while (next && pages < MAX_LIST_PAGES) {
    let body: Json;
    try {
      body = await zendeskJson<Json>(conn, next);
    } catch (err) {
      const unsupported = err instanceof ZendeskApiError && [400, 403, 422].includes(err.status);
      if (pages > 0 || !unsupported || !def.listFallback) throw err;
      body = await zendeskJson<Json>(conn, def.listFallback);
    }
    items.push(...((body[def.collection] as Json[] | undefined) ?? []));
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
  // A agenda é editada como um documento só: dados + intervalos + feriados
  return def.key === "schedules" ? { ...item, holidays: await listHolidays(conn, def, id) } : item;
}

export { writablePayload };

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const holidaysPath = (def: ResourceDef, scheduleId: string) => `${resourcePath(def, def.endpoints.show, scheduleId)}/holidays`;

async function listHolidays(conn: ZendeskConnection, def: ResourceDef, scheduleId: string): Promise<Json[]> {
  return ((await zendeskJson<Json>(conn, holidaysPath(def, scheduleId))).holidays as Json[] | undefined) ?? [];
}

/** Intervalos e feriados têm endpoints próprios; aplica as diferenças depois de gravar nome/fuso. */
async function applyScheduleParts(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<void> {
  if (Array.isArray(payload.intervals)) {
    await zendeskFetch(conn, `${resourcePath(def, def.endpoints.show, id)}/workweek`, jsonInit("PUT", { workweek: { intervals: payload.intervals } }));
  }
  if (!Array.isArray(payload.holidays)) return;
  const current = await listHolidays(conn, def, id);
  const wanted = payload.holidays as Json[];
  const fields = (h: Json) => ({ name: h.name, start_date: h.start_date, end_date: h.end_date });
  const base = holidaysPath(def, id);
  for (const old of current) {
    if (!wanted.some((h) => h.id === old.id)) await zendeskFetch(conn, `${base}/${old.id}`, { method: "DELETE" });
  }
  for (const h of wanted) {
    const old = current.find((c) => c.id === h.id);
    if (!old) await zendeskFetch(conn, base, jsonInit("POST", { holiday: fields(h) }));
    else if (JSON.stringify(fields(old)) !== JSON.stringify(fields(h))) await zendeskFetch(conn, `${base}/${old.id}`, jsonInit("PUT", { holiday: fields(h) }));
  }
}

/** Separa o que vai no corpo do recurso do que tem endpoint próprio. */
function body(def: ResourceDef, payload: Json): Json {
  if (def.key !== "schedules") return toWriteShape(def.key, payload);
  return Object.fromEntries(Object.entries(payload).filter(([k]) => k !== "intervals" && k !== "holidays"));
}

export async function createItem(conn: ZendeskConnection, def: ResourceDef, payload: Json): Promise<Json> {
  if (!def.endpoints.create) throw new AdminHttpError(405, "Este recurso não permite criar itens.");
  const res = await zendeskJson<Json>(conn, def.endpoints.create, jsonInit("POST", { [def.singular]: body(def, payload) }));
  const created = (res[def.singular] as Json) ?? res;
  if (def.key !== "schedules") return created;
  const id = String(created[def.idKey]);
  await applyScheduleParts(conn, def, id, payload);
  return showItem(conn, def, id);
}

export async function updateItem(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<Json> {
  if (!def.endpoints.update) throw new AdminHttpError(405, "Este recurso não permite editar itens.");
  const res = await zendeskJson<Json>(conn, resourcePath(def, def.endpoints.update, id), jsonInit(def.updateMethod ?? "PUT", { [def.singular]: body(def, payload) }));
  if (def.key !== "schedules") return (res[def.singular] as Json) ?? res;
  await applyScheduleParts(conn, def, id, payload);
  return showItem(conn, def, id);
}

export async function deleteItem(conn: ZendeskConnection, def: ResourceDef, id: string): Promise<void> {
  if (!def.endpoints.delete) throw new AdminHttpError(405, "Este recurso não permite excluir itens.");
  await zendeskFetch(conn, resourcePath(def, def.endpoints.delete, id), { method: "DELETE" });
}

export async function reorderItems(conn: ZendeskConnection, def: ResourceDef, ids: (string | number)[]): Promise<void> {
  const r = def.endpoints.reorder;
  if (!r) throw new AdminHttpError(405, "Este recurso não permite reordenar.");
  // ids da Zendesk são numéricos, exceto nos SLAs de grupo (ULID)
  const typed = ids.map((i) => (/^\d+$/.test(String(i)) ? Number(i) : i));
  if (!r.positions) {
    await zendeskFetch(conn, r.path, jsonInit("PUT", { [r.bodyKey!]: typed }));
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
};

export function parseJob(body: Json): JobStatus | null {
  const j = body.job_status as Json | undefined;
  if (!j || typeof j.id !== "string") return null;
  return {
    id: j.id,
    status: (j.status as JobStatus["status"]) ?? "queued",
    total: typeof j.total === "number" ? j.total : null,
    progress: typeof j.progress === "number" ? j.progress : null,
    message: typeof j.message === "string" ? j.message : null,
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
