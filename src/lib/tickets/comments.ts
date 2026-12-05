import type { TicketComment } from "@/lib/dashboard/types";

export type RawComment = {
  id: number;
  author_id: number;
  public: boolean;
  created_at: string;
  plain_body?: string | null;
  body?: string | null;
  html_body?: string | null;
};
export type CommentUser = { id: number; name?: string; role?: string };

const MAX_BODY = 4000;

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  laquo: "«",
  raquo: "»",
};

/** Decodifica entidades HTML (&nbsp;, &amp;, &#39;, &#x27;…) numa única passada. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Converte o texto/HTML de um comentário para texto simples com quebras de linha como na Zendesk. */
export function toPlainText(c: RawComment): string {
  const source = c.plain_body ?? c.html_body ?? c.body ?? "";
  const text = decodeEntities(
    source
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|tr|blockquote)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
  return text.trim().slice(0, MAX_BODY);
}

/**
 * `comments` em qualquer ordem. Devolve os últimos 10 (do mais antigo ao mais recente) e os
 * marcadores de aderência calculados sobre todos os comentários recebidos.
 */
export function buildCommentsView(comments: RawComment[], users: CommentUser[], requesterId: number | null) {
  const userById = new Map(users.map((u) => [u.id, u]));
  const sorted = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));

  const roleOf = (c: RawComment): TicketComment["authorRole"] => {
    if (requesterId !== null && c.author_id === requesterId) return "requester";
    const role = userById.get(c.author_id)?.role;
    return role && role !== "end-user" ? "agent" : "other";
  };

  const mapped = sorted.map((c) => ({ raw: c, role: roleOf(c) }));
  const lastAgent = [...mapped].reverse().find((m) => m.role === "agent" && m.raw.public);
  const lastRequester = [...mapped].reverse().find((m) => m.role === "requester" && m.raw.public);

  return {
    comments: mapped.slice(-10).map(
      ({ raw, role }): TicketComment => ({
        id: raw.id,
        authorName: userById.get(raw.author_id)?.name ?? "Desconhecido",
        authorRole: role,
        isPublic: raw.public,
        createdAt: raw.created_at,
        body: toPlainText(raw),
      }),
    ),
    lastPublicAgentReplyAt: lastAgent?.raw.created_at ?? null,
    lastRequesterCommentAt: lastRequester?.raw.created_at ?? null,
    lastRequesterComment: lastRequester
      ? { body: toPlainText(lastRequester.raw), createdAt: lastRequester.raw.created_at }
      : null,
  };
}
