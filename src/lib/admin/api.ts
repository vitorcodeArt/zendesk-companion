import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError } from "./errors";
import { READONLY_KEYS, resourcePath, type ResourceDef } from "./resources";

// Cliente do motor genérico: reaproveita zendeskFetch (retry em 429 com Retry-After, refresh OAuth,
// bloqueio de host externo). Em português do código: é o equivalente do "zdFetch" da especificação.

export const MAX_LIST_PAGES = 5; // até ~500 itens por recurso

type Json = Record<string, unknown>;

/** Lista até MAX_LIST_PAGES páginas (offset via next_page, ou cursor via links.next). */
export async function listAll(conn: ZendeskConnection, def: ResourceDef): Promise<{ items: Json[]; truncated: boolean }> {
  const items: Json[] = [];
  let next: string | null = def.endpoints.list;
  let pages = 0;
  while (next && pages < MAX_LIST_PAGES) {
    const body: Json = await zendeskJson<Json>(conn, next);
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
  return item;
}

/** Remove campos somente leitura antes de reenviar um objeto à Zendesk. */
export function writablePayload(item: Json, extraOmit: string[] = []): Json {
  const omit = new Set([...READONLY_KEYS, ...extraOmit]);
  return Object.fromEntries(Object.entries(item).filter(([k]) => !omit.has(k)));
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function createItem(conn: ZendeskConnection, def: ResourceDef, payload: Json): Promise<Json> {
  if (!def.endpoints.create) throw new AdminHttpError(405, "Este recurso não permite criar itens.");
  const body = await zendeskJson<Json>(conn, def.endpoints.create, jsonInit("POST", { [def.singular]: payload }));
  return (body[def.singular] as Json) ?? body;
}

export async function updateItem(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<Json> {
  if (!def.endpoints.update) throw new AdminHttpError(405, "Este recurso não permite editar itens.");
  const body = await zendeskJson<Json>(conn, resourcePath(def, def.endpoints.update, id), jsonInit("PUT", { [def.singular]: payload }));
  return (body[def.singular] as Json) ?? body;
}

export async function deleteItem(conn: ZendeskConnection, def: ResourceDef, id: string): Promise<void> {
  if (!def.endpoints.delete) throw new AdminHttpError(405, "Este recurso não permite excluir itens.");
  await zendeskFetch(conn, resourcePath(def, def.endpoints.delete, id), { method: "DELETE" });
}

export async function reorderItems(conn: ZendeskConnection, def: ResourceDef, ids: (string | number)[]): Promise<void> {
  const r = def.endpoints.reorder;
  if (!r) throw new AdminHttpError(405, "Este recurso não permite reordenar.");
  await zendeskFetch(conn, r.path, jsonInit("PUT", { [r.bodyKey]: ids.map((i) => Number(i)) }));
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
