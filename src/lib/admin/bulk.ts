/** Lotes que não cabem no CRUD genérico: tags em tickets e criação de usuários. */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskJson } from "@/lib/zendesk/client";
import { ZendeskApiError } from "@/lib/zendesk/errors";
import { parseJob } from "./api";
import { AdminHttpError, toAdminError } from "./errors";
import type { ImportUser } from "./user-import";

type Json = Record<string, unknown>;
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const MAX_SEARCH_TICKETS = 1000;

/** A busca aceita a sintaxe da Zendesk; `type:ticket` é sempre imposto. */
export const ticketQuery = (query: string) => `type:ticket ${query.replace(/\btype:\S+/gi, "").trim()}`.trim();

export async function searchTickets(conn: ZendeskConnection, query: string) {
  const q = encodeURIComponent(ticketQuery(query));
  const ids: string[] = [];
  const sample: Json[] = [];
  let total = 0;
  let next: string | null = `/api/v2/search?query=${q}&per_page=100`;
  // a busca devolve no máximo 1.000 resultados (10 páginas)
  for (let page = 0; next && page < 10; page++) {
    const body: { count: number; results: Json[]; next_page: string | null } = await zendeskJson(conn, next);
    total = body.count;
    for (const t of body.results) {
      ids.push(String(t.id));
      if (sample.length < 10) sample.push({ id: t.id, subject: t.subject, status: t.status, tags: t.tags });
    }
    next = body.next_page;
  }
  return { total, ids: [...new Set(ids)], sample };
}

/** Acrescenta/remove tags em até 100 tickets, sem sobrescrever as demais. */
export async function updateTicketTags(conn: ZendeskConnection, op: "add" | "remove", tags: string[], ids: string[]): Promise<string> {
  const ticket = op === "add" ? { additional_tags: tags } : { remove_tags: tags };
  const job = parseJob(await zendeskJson<Json>(conn, `/api/v2/tickets/update_many?ids=${ids.join(",")}`, json("PUT", { ticket })));
  if (!job) throw new AdminHttpError(502, "A Zendesk não devolveu o acompanhamento do lote.");
  return job.id;
}

const ONE_BY_ONE_LIMIT = 50;

/**
 * `create_many` quando a conta tem importação em massa habilitada; senão (403), um a um (até 50),
 * para ainda assim informar o resultado de cada linha.
 */
export async function createUsers(conn: ZendeskConnection, users: ImportUser[]) {
  const results: { email: string; success: boolean; status: string }[] = [];
  const jobs: string[] = [];
  try {
    for (let i = 0; i < users.length; i += 100) {
      const job = parseJob(await zendeskJson<Json>(conn, "/api/v2/users/create_many", json("POST", { users: users.slice(i, i + 100) })));
      if (!job) throw new AdminHttpError(502, "A Zendesk não devolveu o acompanhamento do lote.");
      jobs.push(job.id);
    }
    return { jobs, results };
  } catch (err) {
    const notEnabled = jobs.length === 0 && err instanceof ZendeskApiError && err.status === 403;
    if (!notEnabled) throw err;
    if (users.length > ONE_BY_ONE_LIMIT) {
      throw new AdminHttpError(403, `A importação em massa não está habilitada nesta conta (peça ao suporte da Zendesk). Sem ela, envie até ${ONE_BY_ONE_LIMIT} usuários por vez.`);
    }
  }
  for (const user of users) {
    try {
      await zendeskJson<Json>(conn, "/api/v2/users", json("POST", { user }));
      results.push({ email: user.email, success: true, status: "Criado" });
    } catch (err) {
      results.push({ email: user.email, success: false, status: toAdminError(err).message });
    }
  }
  return { jobs, results };
}

