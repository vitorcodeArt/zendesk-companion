/**
 * Simulação local de um gatilho/automação: quais condições passam num cenário e o que as ações fariam.
 * Aproxima a Zendesk; o que não dá para decidir aqui volta como "unknown". Funções puras.
 */
import { actionMessage } from "./blocks";
import { getActions, getConditions, type Row } from "./model";

type Json = Record<string, unknown>;

export type Scenario = {
  update: "Create" | "Change";
  /** Valor atual de cada campo. Ausente = não informado; "" = vazio. */
  facts: Record<string, string>;
  /** Valor antes da atualização (para "mudou", "mudou para"…). */
  previous: Record<string, string>;
  /** Comentário que acompanha a criação/atualização ("" = nenhum). */
  message: string;
  messagePublic: boolean;
};

export type Outcome = "pass" | "fail" | "unknown";
export type CheckedRow = { row: Row; outcome: Outcome };

export const CHANGE_OPERATORS = ["changed", "not_changed", "value", "value_previous", "not_value", "not_value_previous"];
/** Condições respondidas pelo próprio cenário, sem campo para preencher. */
export const SCENARIO_FIELDS = ["update_type", "comment_is_public", "comment_includes_word"];
const RANK: Record<string, string[]> = {
  status: ["new", "open", "pending", "hold", "solved", "closed"],
  priority: ["low", "normal", "high", "urgent"],
};

/** Onde o valor de uma condição fica no cenário (`subject_includes_word` lê o assunto). */
export const factKey = (field: string) => field.replace(/^(subject|description)_includes_word$/, "$1");

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const words = (v: unknown) => (Array.isArray(v) ? v.map(norm) : norm(v).split(/[\s,]+/)).filter(Boolean);
const pass = (ok: boolean): Outcome => (ok ? "pass" : "fail");

function matchText(text: string, operator: string, value: unknown): Outcome {
  const haystack = norm(text);
  const found = new Set(haystack.split(/[^\p{L}\p{N}_-]+/u));
  switch (operator) {
    case "includes": return pass(words(value).some((w) => found.has(w)));
    case "not_includes": return pass(!words(value).some((w) => found.has(w)));
    case "is":
    case "includes_string": return pass(haystack.includes(norm(value)));
    case "is_not":
    case "not_includes_string": return pass(!haystack.includes(norm(value)));
    default: return "unknown";
  }
}

export function checkCondition(row: Row, s: Scenario): Outcome {
  const field = String(row.field ?? "");
  const operator = String(row.operator ?? "is");
  const value = row.value;

  if (field === "update_type") return pass((operator === "is") === (norm(value) === norm(s.update)));
  if (field === "comment_is_public") {
    const present = s.message.trim() !== "";
    const wanted = norm(value);
    const is = wanted === "not_relevant" ? present : wanted === "false" ? present && !s.messagePublic : present && s.messagePublic;
    return pass((operator === "is_not") !== is);
  }
  if (field === "comment_includes_word") return matchText(s.message, operator, value);
  if (field === "subject_includes_word" || field === "description_includes_word") return matchText(s.facts[factKey(field)] ?? "", operator, value);

  const raw = s.facts[field] ?? (field === "current_tags" ? "" : undefined);
  if (CHANGE_OPERATORS.includes(operator)) {
    const negated = operator.startsWith("not_");
    if (s.update === "Create") return pass(negated);
    const before = s.previous[field];
    if (raw === undefined || before === undefined) return "unknown";
    const changed = norm(before) !== norm(raw);
    if (operator === "changed") return pass(changed);
    if (operator === "not_changed") return pass(!changed);
    const side = operator.endsWith("previous") ? before : raw;
    return pass((changed && norm(side) === norm(value)) !== negated);
  }
  if (raw === undefined) return "unknown";
  if (value === "current_user") return "unknown";

  switch (operator) {
    case "is": return pass(norm(raw) === norm(value));
    case "is_not": return pass(norm(raw) !== norm(value));
    case "present": return pass(norm(raw) !== "");
    case "not_present": return pass(norm(raw) === "");
    case "includes":
    case "not_includes": {
      const have = new Set(words(raw));
      return pass((operator === "includes") === words(value).some((w) => have.has(w)));
    }
    case "includes_string":
    case "not_includes_string": return matchText(raw, operator, value);
    case "less_than":
    case "greater_than": {
      const rank = RANK[field];
      const a = rank ? rank.indexOf(norm(raw)) : norm(raw) === "" ? NaN : Number(raw);
      const b = rank ? rank.indexOf(norm(value)) : Number(value);
      if (Number.isNaN(a) || Number.isNaN(b) || a < 0 || b < 0) return "unknown";
      return pass(operator === "less_than" ? a < b : a > b);
    }
    default: return "unknown";
  }
}

export type Verdict = "fires" | "no" | "unknown";

export function simulateRule(item: Json, resource: string, s: Scenario): { all: CheckedRow[]; any: CheckedRow[]; verdict: Verdict } {
  const rows = getConditions(item, resource);
  const check = (list: Row[]) => list.map((row) => ({ row, outcome: checkCondition(row, s) }));
  const all = check(rows.all), any = check(rows.any);
  const anyOk = !any.length || any.some((r) => r.outcome === "pass");
  const failed = all.some((r) => r.outcome === "fail") || (any.length > 0 && any.every((r) => r.outcome === "fail"));
  const verdict: Verdict = failed ? "no" : anyOk && all.every((r) => r.outcome === "pass") ? "fires" : "unknown";
  return { all, any, verdict };
}

/** Troca os marcadores mais comuns; os demais ficam visíveis como estão. */
export function fillPlaceholders(text: string, s: Scenario): string {
  const name = s.facts.requester_name ?? "";
  const known: Record<string, string | undefined> = {
    "ticket.id": s.facts.ticket_id,
    "ticket.title": s.facts.subject,
    "ticket.description": s.facts.description || s.message,
    "ticket.status": s.facts.status,
    "ticket.priority": s.facts.priority,
    "ticket.requester.name": name,
    "ticket.requester.first_name": name.split(/\s+/)[0],
    "ticket.requester.email": s.facts.requester_email,
    "ticket.assignee.name": s.facts.assignee_name,
    "ticket.latest_comment": s.message,
  };
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) => known[key] || whole);
}

export type Reply = { kind: "public" | "internal" | "email" | "webhook"; to?: string; subject?: string; body: string };

/** O que as ações enviam (vira balão na conversa) e o restante, que só altera o ticket. */
export function simulateActions(item: Json, s: Scenario): { replies: Reply[]; changes: Row[] } {
  const actions = getActions(item);
  const internal = actions.some((a) => a.field === "comment_mode_is_public" && String(a.value) === "false");
  const replies: Reply[] = [];
  const changes: Row[] = [];
  for (const row of actions) {
    const field = String(row.field ?? "");
    const message = actionMessage(row);
    const tuple = Array.isArray(row.value) ? row.value.map(String) : [];
    if (message === null) {
      if (field !== "comment_mode_is_public") changes.push(row);
    } else if (field.startsWith("comment_value")) {
      replies.push({ kind: internal ? "internal" : "public", body: fillPlaceholders(message, s) });
    } else if (field === "notification_webhook" || field === "notification_target") {
      replies.push({ kind: "webhook", to: tuple[0], body: fillPlaceholders(message, s) });
    } else {
      const subject = tuple.length > 2 && !field.includes("sms") ? fillPlaceholders(tuple[1], s) : undefined;
      replies.push({ kind: "email", to: tuple[0], subject, body: fillPlaceholders(message, s) });
    }
  }
  return { replies, changes };
}

/** Número do canal (via_id) a partir do nome que a Zendesk devolve no ticket. */
const VIA_IDS: Record<string, string> = {
  web: "0", email: "4", api: "5", chat: "29", whatsapp: "74", native_messaging: "75", sunshine_conversations_api: "87",
};

export type TicketLike = {
  ticket: Json;
  requester?: Json;
  assignee?: Json;
  lastComment?: Json;
};

/** Cenário preenchido com um ticket existente. O "antes" fica por conta de quem simula. */
export function factsFromTicket({ ticket: t, requester, assignee, lastComment }: TicketLike): Pick<Scenario, "facts" | "message" | "messagePublic"> {
  const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const via = str((t.via as Json | undefined)?.channel);
  const facts: Record<string, string> = {
    ticket_id: str(t.id), subject: str(t.subject), description: str(t.description), status: str(t.status), priority: str(t.priority), type: str(t.type),
    group_id: str(t.group_id), assignee_id: str(t.assignee_id), requester_id: str(t.requester_id), organization_id: str(t.organization_id),
    brand_id: str(t.brand_id), ticket_form_id: str(t.ticket_form_id), custom_status_id: str(t.custom_status_id), recipient: str(t.recipient),
    current_tags: Array.isArray(t.tags) ? t.tags.join(" ") : "",
    ticket_is_public: t.is_public === false ? "private" : "public",
    requester_name: str(requester?.name), requester_email: str(requester?.email), requester_role: str(requester?.role) || "end-user",
    assignee_name: str(assignee?.name),
  };
  if (via in VIA_IDS) facts.via_id = facts.current_via_id = VIA_IDS[via];
  for (const f of (Array.isArray(t.custom_fields) ? t.custom_fields : []) as Json[]) {
    facts[`custom_fields_${String(f.id)}`] = Array.isArray(f.value) ? f.value.join(" ") : str(f.value);
  }
  return { facts, message: str(lastComment?.plain_body ?? lastComment?.body), messagePublic: lastComment?.public !== false };
}
