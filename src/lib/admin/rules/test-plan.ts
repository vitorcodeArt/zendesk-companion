/**
 * Teste real de um gatilho: o que será criado (cópia + ticket) e como ler o resultado. Funções puras,
 * usadas pela tela (prévia) e pelo servidor (execução).
 */
import { updateAuthor } from "./auto-scenario";
import { getActions, getConditions, type Row } from "./model";
import { checkCondition, type Scenario } from "./simulate";

type Json = Record<string, unknown>;

export const TEST_PREFIX = "[TESTE ZC]";
export const TEST_USER = { name: "Cliente Teste (Zendesk Companion)", email: "teste@example.com" };
/** Canal de um ticket criado pela API ("Web service"). */
const API_VIA = "5";
const CHANNEL_FIELDS = ["via_id", "current_via_id"];
const TICKET_FIELDS = ["status", "priority", "type", "group_id", "assignee_id", "brand_id", "ticket_form_id", "custom_status_id"];
/** Condições que o cenário reproduz sem precisar de um campo do ticket. */
const BY_SCENARIO = [...CHANNEL_FIELDS, "current_tags", "update_type", "comment_is_public", "comment_includes_word", "subject_includes_word", "description_includes_word", "requester_role"];

export type TestOptions = {
  /** Deixa de fora e-mails e webhooks que alcançam alguém além do cliente de teste. */
  skipExternal: boolean;
  /** Quem faz a atualização no cenário "ticket atualizado". */
  updateBy: "customer" | "agent";
};

export type TestPlan = {
  trigger: Json;
  create: Json;
  update: Json | null;
  /** Condições de canal que um ticket da API não cumpre e saíram da cópia. */
  removedConditions: Row[];
  skippedActions: Row[];
  /** Campos das condições que o ticket de teste não consegue reproduzir. */
  notReproduced: string[];
  markerTag: string;
};

const reachesOutside = (a: Row) => {
  const field = String(a.field);
  if (!field.startsWith("notification_")) return false;
  return !(field === "notification_user" && Array.isArray(a.value) && a.value[0] === "requester_id");
};

const typed = (v: string) => (v === "true" ? true : v === "false" ? false : v);
const tagList = (v: string | undefined) => (v ?? "").split(/[\s,]+/).filter(Boolean);

export function planTest(item: Json, s: Scenario, tag: string, options: TestOptions): TestPlan {
  const rows = getConditions(item, "triggers");
  const viaApi: Scenario = { ...s, facts: { ...s.facts, via_id: API_VIA, current_via_id: API_VIA } };
  const blocked = (r: Row) => CHANNEL_FIELDS.includes(String(r.field)) && checkCondition(r, viaApi) === "fail";

  const all = rows.all.filter((r) => !blocked(r));
  const removedConditions = rows.all.filter(blocked);
  let any = rows.any;
  // um "pelo menos uma" que dependia do canal deixaria a cópia sem chance de disparar
  if (any.some(blocked) && !any.some((r) => checkCondition(r, viaApi) === "pass")) {
    removedConditions.push(...any);
    any = [];
  }

  const actions = getActions(item);
  const skippedActions = options.skipExternal ? actions.filter(reachesOutside) : [];
  const markerTag = `${tag}_ok`;

  const trigger: Json = {
    title: `${TEST_PREFIX} ${String(item.title ?? "gatilho")}`.slice(0, 250),
    active: true,
    ...(item.category_id ? { category_id: item.category_id } : {}),
    conditions: { all: [...all, { field: "current_tags", operator: "includes", value: tag }], any },
    // a tag de marcação mostra se a cópia disparou, mesmo que as outras ações não deixem rastro
    actions: [...actions.filter((a) => !skippedActions.includes(a)), { field: "current_tags", value: markerTag }],
  };

  const used = new Set([...rows.all, ...rows.any].map((r) => String(r.field)));
  const fields = [...used].filter((f) => TICKET_FIELDS.includes(f) || f.startsWith("custom_fields_"));
  const ticketValues = (values: (field: string) => string | undefined) => {
    const out: Json = {};
    const custom: Json[] = [];
    for (const f of fields) {
      const v = values(f);
      if (v === undefined || v === "") continue;
      if (f.startsWith("custom_fields_")) custom.push({ id: Number(f.slice("custom_fields_".length)), value: typed(v) });
      else out[f] = v;
    }
    if (out.custom_status_id) delete out.status; // o status personalizado já define a categoria
    if (custom.length) out.custom_fields = custom;
    return out;
  };

  const changing = s.update === "Change";
  const subject = s.facts.subject || "Teste do Zendesk Companion";
  const before = (f: string) => (changing ? (s.previous[f] ?? s.facts[f]) : s.facts[f]);
  const tags = used.has("current_tags") ? tagList(before("current_tags")) : [];
  const message = s.message.trim();
  const create: Json = {
    subject,
    comment: { body: changing ? s.facts.description || subject : message || s.facts.description || subject, public: changing ? true : s.messagePublic },
    tags: [tag, ...tags],
    ...ticketValues(before),
  };

  let update: Json | null = null;
  if (changing) {
    update = ticketValues((f) => (s.facts[f] !== before(f) ? s.facts[f] : undefined));
    if (used.has("current_tags") && s.facts.current_tags !== before("current_tags")) update.tags = [tag, ...tagList(s.facts.current_tags)];
    if (message) update.comment = { body: message, public: s.messagePublic };
    // sem nada para mudar a Zendesk não cria evento: um comentário interno força a atualização
    if (!Object.keys(update).length) update.comment = { body: "Atualização de teste.", public: false };
  }

  // "usuário atual" é quem faz a requisição (a sua conta, de agente), mesmo com o comentário em nome do cliente
  const notReproduced = [...used].filter((f) => !fields.includes(f) && !BY_SCENARIO.includes(f) && !(f === "role" && updateAuthor(item) === "agent"));
  return { trigger, create, update, removedConditions, skippedActions, notReproduced, markerTag };
}

export type TestEvent =
  | { kind: "message"; author: "customer" | "agent" | "rule"; rule?: string; fromCopy: boolean; public: boolean; body: string }
  | { kind: "email"; rule?: string; fromCopy: boolean; subject: string; body: string }
  | { kind: "change"; rule?: string; fromCopy: boolean; field: string; value: string };

type Via = { source?: { rel?: string; from?: { id?: unknown; title?: string } } };
type AuditEvent = { type?: string; body?: unknown; plain_body?: unknown; subject?: unknown; public?: boolean; author_id?: unknown; field_name?: unknown; value?: unknown; via?: Via };
export type Audit = { via?: Via; events?: AuditEvent[] };

/** Transforma as auditorias do ticket de teste numa linha do tempo, dizendo qual regra fez cada coisa. */
export function readAudits(audits: Audit[], copyId: string, customerId: string): TestEvent[] {
  const out: TestEvent[] = [];
  for (const audit of audits) {
    for (const e of audit.events ?? []) {
      // a resposta automática é assíncrona e pode vir numa auditoria própria, marcada só no topo
      const source = e.via?.source ?? audit.via?.source;
      const byRule = source?.rel === "trigger" || source?.rel === "automation";
      const rule = byRule ? String(source?.from?.title ?? "regra") : undefined;
      const fromCopy = byRule && String(source?.from?.id) === copyId;
      const body = String(e.plain_body ?? e.body ?? "").trim();
      if (e.type === "Comment") {
        const author = byRule ? "rule" : String(e.author_id) === customerId ? "customer" : "agent";
        out.push({ kind: "message", author, rule, fromCopy, public: e.public !== false, body });
      } else if (e.type === "Notification" || e.type === "Cc") {
        if (byRule) out.push({ kind: "email", rule, fromCopy, subject: String(e.subject ?? ""), body: body.replace(/<[^>]*>/g, " ").trim() });
      } else if (e.type === "Change" && byRule) {
        out.push({ kind: "change", rule, fromCopy, field: String(e.field_name ?? ""), value: Array.isArray(e.value) ? e.value.join(" ") : String(e.value ?? "") });
      }
    }
  }
  return out;
}
