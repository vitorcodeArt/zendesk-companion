/** A regra "em português", para tabelas, busca e diff. */
import type { Definitions, FieldDef } from "./definitions";
import { getActions, getConditions, hasActions, hasConditions, type Row } from "./model";
import { FIELD_LABELS, OPERATOR_LABELS, SPECIAL_VALUES, VALUE_LABELS } from "./labels";

type Json = Record<string, unknown>;
const NOUN_ONLY = (label: string) => label.replace(/^(o|a|os|as) /, "");

const find = (defs: FieldDef[] | undefined, field: string) => defs?.find((d) => d.field === field);

export function valueText(field: string, value: unknown, def: FieldDef | undefined): string {
  if (Array.isArray(value)) return value.map((v) => valueText(field, v, def)).join(", ");
  const s = value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
  const own = VALUE_LABELS[field]?.[s];
  if (own) return own;
  const fromZendesk = def?.values?.find((o) => String(o.value) === s)?.title;
  if (s in SPECIAL_VALUES) return SPECIAL_VALUES[s];
  return fromZendesk ?? s;
}

const fieldText = (field: string, def: FieldDef | undefined) => FIELD_LABELS[field] ?? `“${def?.title ?? field}”`;

/** Nome do campo para um rótulo de formulário (sem o artigo). */
export function fieldName(field: string, def?: FieldDef): string {
  const name = FIELD_LABELS[field] ? NOUN_ONLY(FIELD_LABELS[field]) : (def?.title ?? field);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function describeCondition(row: Row, defs?: FieldDef[]): string {
  const field = String(row?.field ?? "?");
  const def = find(defs, field);
  const op = String(row.operator ?? "is");
  const parts = [fieldText(field, def), OPERATOR_LABELS[op] ?? def?.operators?.find((o) => o.value === op)?.title ?? op];
  if (row.value !== undefined && !["changed", "not_changed", "present", "not_present"].includes(op)) parts.push(valueText(field, row.value, def));
  return parts.join(" ");
}

const clip = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function describeAction(row: Row, defs?: FieldDef[]): string {
  const field = String(row?.field ?? "?");
  const def = find(defs, field);
  const raw = row.value;
  const v = () => valueText(field, raw, def);
  const tuple = Array.isArray(raw) ? raw.map(String) : [];
  const first = () => valueText(field, tuple[0], def);
  switch (field) {
    case "status": return `mudar o status para ${v()}`;
    case "priority": return `definir a prioridade ${v()}`;
    case "type": return `definir o tipo ${v()}`;
    case "group_id": return `atribuir ao grupo ${v()}`;
    case "assignee_id": return `atribuir a ${v()}`;
    case "current_tags": return `adicionar as tags ${v()}`;
    case "set_tags": return `definir as tags ${v()}`;
    case "remove_tags": return `remover as tags ${v()}`;
    case "subject": return `definir o assunto “${clip(v())}”`;
    case "comment_value":
    case "comment_value_html": return `comentar “${clip((tuple.at(-1) ?? String(raw ?? "")).replace(/<[^>]*>/g, " ").trim())}”`;
    case "reply_public": return `responder ao cliente “${clip(String(raw ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim())}”`;
    case "comment_mode_is_public": return String(raw) === "true" ? "comentário público" : "comentário interno";
    case "notification_user": return `enviar e-mail para ${first()} (“${clip(tuple[1] ?? "")}”)`;
    case "notification_group": return `enviar e-mail ao grupo ${first()} (“${clip(tuple[1] ?? "")}”)`;
    case "notification_webhook": return `acionar o webhook ${first()}`;
    case "notification_target": return `acionar o destino ${first()}`;
    default: return `definir ${NOUN_ONLY(fieldText(field, def))} = ${clip(v(), 60)}`;
  }
}

export function describeRule(item: Json, resource: string, defs?: Definitions): string {
  const parts: string[] = [];
  if (hasConditions(resource)) {
    const { all, any } = getConditions(item, resource);
    const a = all.map((r) => describeCondition(r, defs?.all));
    if (any.length) a.push(`${all.length ? "pelo menos um de: " : ""}(${any.map((r) => describeCondition(r, defs?.any)).join(" OU ")})`);
    const when = resource === "views" ? "Mostra tickets em que" : resource.endsWith("slas") || resource === "queues" ? "Vale para tickets em que" : "Quando";
    if (a.length) parts.push(`${when} ${a.join(" E ")}`);
  }
  if (hasActions(resource)) {
    const actions = getActions(item).map((r) => describeAction(r, defs?.actions));
    if (actions.length) parts.push(`${resource === "macros" && !parts.length ? "Ao aplicar " : ""}→ ${actions.join(", ")}`);
  }
  return parts.join(" ");
}

/** Texto para buscar dentro de condições/ações (tag, id de campo, nome do grupo…). */
export function ruleSearchText(item: Json, resource: string, defs?: Definitions): string {
  const raw = JSON.stringify([getConditions(item, hasConditions(resource) ? resource : "triggers"), getActions(item)]);
  return `${raw} ${describeRule(item, resource, defs)}`.toLowerCase();
}
