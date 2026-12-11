/** Quem atendeu o ticket: agente humano, agente de IA ou os dois. Funções puras. */

export type SupportType = "humano" | "ia" | "ia_depois_humano" | "sem_resposta";

export type AiConfig = {
  /** Ids ou nomes dos usuários que são IA. */
  users: string[];
  /** Tags do ticket que começam assim indicam atendimento por bot. */
  tagPrefixes: string[];
};
const DEFAULT_PREFIXES = ["bot_"];

/**
 * Config por instância, na variável AI_SUPPORT_CONFIG:
 * `{"*": {"tagPrefixes": ["bot_"]}, "minhaempresa": {"users": ["123456", "Assistente Virtual"]}}`.
 * "*" vale para todas; os usuários se somam e os prefixos da instância substituem os gerais.
 */
export function aiConfigFor(subdomain: string, raw: string | undefined = process.env.AI_SUPPORT_CONFIG): AiConfig {
  let all: Record<string, { users?: unknown; tagPrefixes?: unknown }> = {};
  try {
    if (raw?.trim()) all = JSON.parse(raw);
  } catch {
    console.warn("[support-type] AI_SUPPORT_CONFIG não é um JSON válido; usando o padrão.");
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : null);
  const own = all?.[subdomain];
  const common = all?.["*"];
  return {
    users: [...(list(common?.users) ?? []), ...(list(own?.users) ?? [])],
    tagPrefixes: list(own?.tagPrefixes) ?? list(common?.tagPrefixes) ?? DEFAULT_PREFIXES,
  };
}

export type SupportComment = {
  author_id: number;
  public?: boolean;
  created_at: string;
  via?: { channel?: string | number; source?: { rel?: string | null; from?: { name?: string | null } } };
};
export type SupportUser = { id: number; name?: string; role?: string; tags?: string[]; user_fields?: Record<string, unknown> };

export type Author = "ai" | "human" | "other";

const BOT_VIA = /answer_?bot|ai_?agent/i;
const BOT_NAME = /\b(answer ?bot|ai agent|bot)\b/i;
const MESSAGING = /messaging|sunshine|chat/i;
const SYSTEM_ID = -1;

const markedAsBot = (u: SupportUser | undefined) => Boolean(u?.tags?.some((t) => t === "bot" || t === "ai_agent") || u?.user_fields?.bot === true);

/** "other" é quem não conta como atendimento: o solicitante, outros clientes e automações. */
export function authorOf(c: SupportComment, user: SupportUser | undefined, requesterId: number | null, config: AiConfig): Author {
  if (c.author_id === requesterId) return "other";
  const name = user?.name?.toLowerCase();
  if (config.users.some((u) => u === String(c.author_id) || u.toLowerCase() === name)) return "ai";
  if (markedAsBot(user)) return "ai";
  const { channel, source } = c.via ?? {};
  if (BOT_VIA.test(`${channel ?? ""} ${source?.rel ?? ""}`) || BOT_NAME.test(source?.from?.name ?? "")) return "ai";
  if (user?.role === "agent" || user?.role === "admin") return "human";
  // o bot da mensageria escreve como sistema ("Zendesk"); fora dela, é gatilho ou automação
  if ((c.author_id === SYSTEM_ID || name === "zendesk") && MESSAGING.test(String(channel ?? ""))) return "ai";
  return "other";
}

export type Support = { supportType: SupportType; firstHumanReplyAt: string | null; botMessages: number; humanMessages: number };

export type ClassifiedTicket = {
  requesterId: number | null;
  tags: string[];
  channel?: string | null;
  /** Campo `support_type` da Zendesk. */
  zendeskSupportType?: string | null;
};

/**
 * Só comentários públicos contam. O `support_type` da Zendesk manda sobre a dedução pelos comentários:
 * `ai_agent` = a IA atendeu sozinha; `agent` = um humano participou (a Zendesk só garante isso na mensageria).
 */
export function classifySupport(comments: SupportComment[], users: SupportUser[], ticket: ClassifiedTicket, config: AiConfig): Support {
  const byId = new Map(users.map((u) => [u.id, u]));
  const authored = comments
    .filter((c) => c.public !== false)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .map((c) => ({ at: c.created_at, who: authorOf(c, byId.get(c.author_id), ticket.requesterId, config) }));
  if (ticket.zendeskSupportType === "ai_agent") {
    // o bot pode escrever com um usuário de agente: aqui toda resposta é dele
    return { supportType: "ia", firstHumanReplyAt: null, botMessages: authored.filter((a) => a.who !== "other").length, humanMessages: 0 };
  }
  const ai = authored.filter((a) => a.who === "ai");
  const human = authored.filter((a) => a.who === "human");
  const tagged = ticket.tags.some((t) => config.tagPrefixes.some((p) => t.startsWith(p)));
  const hasAi = tagged || ai.length > 0;

  let supportType: SupportType = "sem_resposta";
  if (human.length && hasAi) {
    // a tag de bot indica que ele atendeu primeiro; sem ela, vale a ordem das mensagens
    // (um bot que só aparece depois do humano, como uma pesquisa, não muda quem atendeu)
    supportType = tagged || Date.parse(ai[0].at) < Date.parse(human[0].at) ? "ia_depois_humano" : "humano";
  } else if (human.length) supportType = "humano";
  else if (hasAi) {
    // já passou para um humano, que ainda não respondeu
    supportType = ticket.zendeskSupportType === "agent" && MESSAGING.test(ticket.channel ?? "") ? "ia_depois_humano" : "ia";
  }

  return { supportType, firstHumanReplyAt: human[0]?.at ?? null, botMessages: ai.length, humanMessages: human.length };
}
