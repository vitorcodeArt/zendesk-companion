/** Análises somente leitura da configuração (funções puras). Usadas pelo Claude via MCP. */
import { findFieldUsage } from "./fields";
import { stableStringify } from "./diff";
import { getActions, getConditions, hasConditions, type Row } from "./rules/model";

type Json = Record<string, unknown>;
export type Finding = { type: string; message: string; items: { resource: string; id: string; title: string }[] };

const ref = (resource: string, i: Json) => ({ resource, id: String(i.id), title: String(i.title ?? i.name ?? i.id) });
const active = (list: Json[]) => list.filter((i) => i.active !== false);

const conditionsKey = (rule: Json, resource: string) => {
  const { all, any } = getConditions(rule, resource);
  const norm = (rows: Row[]) => rows.map((r) => stableStringify({ field: r.field, operator: r.operator, value: String(r.value ?? "") })).sort();
  return stableStringify([norm(all), norm(any)]);
};

/** Ações que acumulam (várias regras podem fazer sem se anular). */
const ADDITIVE = /^(notification_|current_tags$|remove_tags$|comment_value|deflection|follower$|cc$)/;

/** Regras ativas com as mesmas condições: duplicadas, conflitantes ou só sobrepostas. */
export function conflictingRules(resource: "triggers" | "automations", rules: Json[]): Finding[] {
  const groups = new Map<string, Json[]>();
  for (const rule of active(rules)) {
    const key = conditionsKey(rule, resource);
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((group) => {
    const actions = group.map((r) => getActions(r).map((a) => stableStringify(a)).sort().join("|"));
    const items = group.map((r) => ref(resource, r));
    if (new Set(actions).size === 1) return { type: "duplicate", message: "Condições e ações idênticas.", items };
    const values = new Map<string, Set<string>>();
    for (const rule of group) {
      for (const a of getActions(rule)) {
        const field = String(a.field);
        if (!ADDITIVE.test(field)) values.set(field, (values.get(field) ?? new Set()).add(stableStringify(a.value)));
      }
    }
    const clash = [...values].filter(([, v]) => v.size > 1).map(([field]) => field);
    return clash.length
      ? { type: "conflict", message: `Mesmas condições com valores diferentes para: ${clash.join(", ")}.`, items }
      : { type: "same_conditions", message: "Mesmas condições (ações diferentes, sem conflito direto).", items };
  });
}

export type References = {
  rules: Record<string, Json[]>;
  fields?: Json[];
  groups?: Json[];
  /** Agentes e admins; ausente quando a lista veio incompleta. */
  agents?: Json[];
  forms?: Json[];
  brands?: Json[];
};

/** Condições e ações que apontam para algo que não existe ou está inativo. */
export function brokenReferences(r: References): Finding[] {
  const out: Finding[] = [];
  const check = (resource: string, rule: Json, what: string, value: unknown, list: Json[] | undefined) => {
    const id = String(value ?? "");
    // valores especiais (current_user, all_agents, vazio…) não são ids
    if (!list || !/^\d+$/.test(id)) return;
    const found = list.find((i) => String(i.id) === id);
    const problem = !found ? "inexistente" : found.active === false || found.suspended === true ? "inativo" : null;
    if (problem) out.push({ type: "broken_reference", message: `Referencia ${what} ${problem}: ${found ? String(found.title ?? found.name) : id} (${id}).`, items: [ref(resource, rule)] });
  };
  for (const [resource, rules] of Object.entries(r.rules)) {
    for (const rule of active(rules)) {
      const conditions = hasConditions(resource) ? getConditions(rule, resource) : { all: [], any: [] };
      for (const row of [...conditions.all, ...conditions.any, ...getActions(rule)]) {
        const field = String(row.field ?? "");
        const custom = field.match(/^(?:custom_fields_|ticket_fields_)(\d+)$/);
        if (custom) check(resource, rule, "campo", custom[1], r.fields);
        const value = Array.isArray(row.value) ? row.value[0] : row.value;
        if (field === "group_id" || field === "notification_group") check(resource, rule, "grupo", value, r.groups);
        if (field === "assignee_id" || field === "notification_user") check(resource, rule, "agente", value, r.agents);
        if (field === "ticket_form_id") check(resource, rule, "formulário", value, r.forms);
        if (field === "brand_id") check(resource, rule, "marca", value, r.brands);
      }
      const restriction = rule.restriction as { type?: string; ids?: unknown[]; id?: unknown } | null | undefined;
      if (restriction?.type === "Group") for (const id of restriction.ids ?? [restriction.id]) check(resource, rule, "grupo (restrição)", id, r.groups);
    }
  }
  return out;
}

export function unusedMacros(macros: Json[]): Finding[] {
  return active(macros)
    .filter((m) => m.usage_30d === 0)
    .map((m) => ({ type: "unused_macro", message: "Sem uso nos últimos 30 dias.", items: [ref("macros", m)] }));
}

/** Campos personalizados fora de todos os formulários e regras. */
export function unusedFields(fields: Json[], sources: { forms: Json[]; triggers: Json[]; automations: Json[]; macros: Json[]; views: Json[] }): Finding[] {
  return active(fields)
    .filter((f) => f.removable !== false && findFieldUsage("ticket-fields", f, sources).length === 0)
    .map((f) => ({ type: "unused_field", message: "Não aparece em formulários nem regras.", items: [ref("ticket-fields", f)] }));
}

export function emptyViews(views: Json[], counts: { view_id: unknown; value: number | null }[]): Finding[] {
  const zero = new Set(counts.filter((c) => c.value === 0).map((c) => String(c.view_id)));
  return views.filter((v) => zero.has(String(v.id))).map((v) => ({ type: "empty_view", message: "Sem tickets agora.", items: [ref("views", v)] }));
}
