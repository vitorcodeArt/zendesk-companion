/** Busca de tickets por texto e as datas de cada um. Só leituras. */
import { MAX_SEARCH_TICKETS, ticketQuery } from "@/lib/admin/bulk";
import { zendeskJson, type ConnectionAuth } from "@/lib/zendesk/client";

const PAGE = 100;

export type SortBy = "created_at" | "updated_at";
export type SortOrder = "asc" | "desc";

export type SearchedTicket = {
  id: number;
  subject: string | null;
  status: string;
  via?: { channel?: string | number };
  brand_id: number | null;
  group_id: number | null;
  assignee_id: number | null;
  requester_id: number | null;
  tags: string[];
  /** "agent" ou "ai_agent", quando a Zendesk informa. */
  support_type?: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * `/search` e não `/search/export`: o export não aceita ordenação (só `created_at`) nem informa o total.
 * Em troca, a Zendesk entrega no máximo 1.000 resultados por busca.
 */
export function searchPath(query: string, sortBy: SortBy, sortOrder: SortOrder, page: number): string {
  const p = new URLSearchParams({ query: ticketQuery(query), sort_by: sortBy, sort_order: sortOrder, per_page: String(PAGE), page: String(page) });
  return `/api/v2/search.json?${p}`;
}

/** `offset` é quantos resultados já foram entregues; o próximo cursor é esse número. */
export async function searchTicketPage(
  conn: ConnectionAuth,
  input: { query: string; sortBy: SortBy; sortOrder: SortOrder; limit: number; offset: number },
): Promise<{ tickets: SearchedTicket[]; total: number; truncated: boolean; nextOffset: number | null }> {
  const found = new Map<number, SearchedTicket>(); // a paginação por página pode repetir itens
  let position = input.offset;
  let taken = 0;
  let total = 0;
  // pedir além do milésimo resultado dá erro 422
  while (taken < input.limit && position < MAX_SEARCH_TICKETS) {
    const body = await zendeskJson<{ count: number; results: SearchedTicket[] }>(
      conn, searchPath(input.query, input.sortBy, input.sortOrder, Math.floor(position / PAGE) + 1),
    );
    total = body.count;
    const start = position % PAGE;
    const chunk = body.results.slice(start, start + Math.min(input.limit - taken, MAX_SEARCH_TICKETS - position));
    for (const t of chunk) found.set(t.id, t);
    taken += chunk.length;
    position += chunk.length;
    if (!chunk.length || position >= total) break;
  }
  const reachable = Math.min(total, MAX_SEARCH_TICKETS);
  return { tickets: [...found.values()], total, truncated: total > MAX_SEARCH_TICKETS, nextOffset: taken && position < reachable ? position : null };
}

type Metric = { ticket_id?: number; solved_at?: string | null };

/** `solved_at` e `support_type` de cada ticket, em lotes de 100. */
export async function fetchTicketFacts(conn: ConnectionAuth, ids: number[]) {
  const solvedAt = new Map<number, string>();
  const supportType = new Map<number, string>();
  for (let i = 0; i < ids.length; i += PAGE) {
    const body = await zendeskJson<{ tickets?: { id: number; support_type?: string | null; metric_set?: Metric }[]; metric_sets?: Metric[] }>(
      conn, `/api/v2/tickets/show_many.json?ids=${ids.slice(i, i + PAGE).join(",")}&include=metric_sets`,
    );
    // a Zendesk pode devolver as métricas dentro de cada ticket ou numa lista à parte
    for (const t of body.tickets ?? []) {
      if (t.metric_set?.solved_at) solvedAt.set(t.id, t.metric_set.solved_at);
      if (t.support_type) supportType.set(t.id, t.support_type);
    }
    for (const m of body.metric_sets ?? []) if (m.ticket_id && m.solved_at) solvedAt.set(m.ticket_id, m.solved_at);
  }
  return { solvedAt, supportType };
}

/** A busca pediu só tickets de IA: todos são, mesmo que o campo não venha na resposta. */
export const onlyAiQuery = (query: string) => /(^|\s)support_type:ai_agent\b/i.test(query) && !/(^|\s)support_type:agent\b/i.test(query);

const DAY = 86_400_000;

/** Duração até a solução, ou até agora se ainda aberto. Um ticket reaberto não conta a solução antiga. */
export function ticketTiming(status: string, createdAt: string, solvedAt: string | undefined, now: number) {
  const isSolved = status === "solved" || status === "closed";
  const end = isSolved && solvedAt ? Date.parse(solvedAt) : null;
  return {
    isSolved,
    solvedAt: end === null ? null : solvedAt!,
    // resolvido sem a data (métrica indisponível): melhor não informar do que contar até hoje
    durationDays: isSolved && end === null ? null : Math.round((((end ?? now) - Date.parse(createdAt)) / DAY) * 10) / 10,
  };
}
