/** Monta sozinho um cenário que cumpre as condições da regra, para testar sem preencher nada. Funções puras. */
import type { FieldDef } from "./definitions";
import { getConditions, type Row } from "./model";
import { factKey, type Scenario } from "./simulate";

type Json = Record<string, unknown>;

export const FIRST_MESSAGE = "Olá, preciso de ajuda.";
const RANK: Record<string, string[]> = {
  status: ["new", "open", "pending", "hold", "solved"],
  priority: ["low", "normal", "high", "urgent"],
};
const CHANGES = ["changed", "value", "value_previous", "not_value", "not_value_previous"];

const first = (v: unknown) => String(Array.isArray(v) ? v[0] : (v ?? "")).trim().split(/[\s,]+/)[0] ?? "";

/** Um valor plausível diferente de `not`. */
function other(field: string, not: string, defs: FieldDef[]): string {
  const known = RANK[field] ?? defs.find((d) => d.field === field)?.values?.map((o) => String(o.value)) ?? [];
  return known.find((v) => v !== "" && v !== not) ?? (field === "status" || field === "priority" ? "" : "outro");
}

function apply(s: Scenario, row: Row, defs: FieldDef[]) {
  const field = String(row.field ?? "");
  const operator = String(row.operator ?? "is");
  const value = String(Array.isArray(row.value) ? row.value[0] : (row.value ?? ""));
  const negated = operator === "is_not" || operator.startsWith("not_");

  if (field === "update_type") {
    s.update = (value === "Create") !== negated ? "Create" : "Change";
  } else if (field === "comment_is_public") {
    s.messagePublic = (value === "false") === negated;
    s.message ||= FIRST_MESSAGE;
  } else if (field === "comment_includes_word") {
    s.message = `${s.message} ${negated ? "" : first(row.value)}`.trim() || FIRST_MESSAGE;
  } else if (field.endsWith("_includes_word")) {
    if (!negated) s.facts[factKey(field)] = `${s.facts[factKey(field)] ?? ""} ${first(row.value)}`.trim();
  } else if (field === "current_tags") {
    if (operator === "includes") s.facts.current_tags = `${s.facts.current_tags ?? ""} ${first(row.value)}`.trim();
  } else if (CHANGES.includes(operator)) {
    if (operator.startsWith("not_")) return;
    s.update = "Change";
    if (operator === "value") [s.facts[field], s.previous[field]] = [value, other(field, value, defs)];
    else if (operator === "value_previous") [s.previous[field], s.facts[field]] = [value, other(field, value, defs)];
    else {
      s.facts[field] ||= other(field, "", defs);
      s.previous[field] = other(field, s.facts[field], defs);
    }
  } else if (operator === "is" || operator === "includes" || operator === "includes_string") {
    s.facts[field] = operator === "includes" ? first(row.value) : value;
  } else if (operator === "is_not") {
    s.facts[field] = other(field, value, defs);
  } else if (operator === "not_present" || operator === "not_includes" || operator === "not_includes_string") {
    s.facts[field] ??= operator === "not_present" ? "" : other(field, value, defs);
  } else if (operator === "present") {
    s.facts[field] ||= other(field, "", defs);
  } else if (operator.startsWith("less_than") || operator.startsWith("greater_than")) {
    const up = operator.startsWith("greater_than");
    const rank = RANK[field];
    s.facts[field] = rank ? (rank[rank.indexOf(value) + (up ? 1 : -1)] ?? "") : String(Math.max(0, Number(value) + (up ? 1 : -1)));
  }
}

export function autoScenario(item: Json, resource: string, defs: FieldDef[] = []): Scenario {
  const { all, any } = getConditions(item, resource);
  const s: Scenario = {
    update: resource === "automations" ? "Change" : "Create",
    facts: { subject: "Preciso de ajuda", requester_name: "Cliente Teste", requester_role: "end-user" },
    previous: {},
    message: "",
    messagePublic: true,
  };
  // do "pelo menos uma" basta a primeira
  for (const row of [...all, ...any.slice(0, 1)]) apply(s, row, defs);
  if (s.update === "Create" && !s.message) s.message = FIRST_MESSAGE;
  return s;
}

/** Quem a regra exige que faça a atualização ("Usuário atual"). */
export function updateAuthor(item: Json): "customer" | "agent" {
  const { all, any } = getConditions(item, "triggers");
  const role = [...all, ...any].find((r) => r.field === "role");
  if (!role) return "agent";
  const wantsCustomer = /end/i.test(String(role.value)) !== (role.operator === "is_not");
  return wantsCustomer ? "customer" : "agent";
}
