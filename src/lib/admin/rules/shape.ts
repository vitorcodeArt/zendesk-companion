/**
 * A Zendesk lê e grava regras em formatos diferentes. Aqui fica o "formato de gravação", usado pelo editor,
 * pelo diff, pelo clonar e pelo desfazer. Funções puras e idempotentes.
 */
import { stableStringify } from "../diff";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);

const RULES = new Set(["triggers", "automations", "macros", "views", "slas", "group-slas"]);

/** Recursos fora das Regras que também devolvem placeholders `raw_*`. */
const RAW_KEYS: Record<string, string[]> = {
  "ticket-fields": ["title", "description", "title_in_portal", "agent_description"],
  "user-fields": ["title", "description"],
  "organization-fields": ["title", "description"],
  "ticket-forms": ["name", "display_name"],
  "custom-statuses": ["agent_label", "end_user_label", "description", "end_user_description"],
};

function unraw(item: Json, keys: string[]): Json {
  const out: Json = { ...item };
  for (const k of keys) {
    if (typeof out[`raw_${k}`] === "string") out[k] = out[`raw_${k}`];
    delete out[`raw_${k}`];
  }
  return out;
}

export function toWriteShape(resource: string, item: Json): Json {
  if (resource in RAW_KEYS) {
    const out = unraw(item, RAW_KEYS[resource]);
    delete out.system_field_options;
    if (Array.isArray(out.custom_field_options)) {
      out.custom_field_options = (out.custom_field_options as Json[]).map((o) => {
        const option = unraw(o, ["name"]);
        delete option.url;
        delete option.position; // a ordem é a posição no array
        return option;
      });
    }
    return out;
  }
  if (resource === "dynamic-content") {
    const out: Json = { ...item };
    delete out.placeholder;
    delete out.outdated;
    if (Array.isArray(out.variants)) {
      out.variants = (out.variants as Json[]).map((v) => Object.fromEntries(Object.entries(v).filter(([k]) => !["url", "outdated", "created_at", "updated_at"].includes(k))));
    }
    return out;
  }
  if (!RULES.has(resource)) return item;
  const out: Json = { ...item };
  delete out.default;
  delete out.permissions;
  delete out.app_installation;
  // raw_* guarda o placeholder de conteúdo dinâmico; é ele que deve voltar para a Zendesk
  for (const k of ["title", "description"]) {
    if (typeof out[`raw_${k}`] === "string") out[k] = out[`raw_${k}`];
    delete out[`raw_${k}`];
  }
  // Automações e visualizações: all/any no topo, não dentro de `conditions`
  if ((resource === "automations" || resource === "views") && isObj(out.conditions)) {
    out.all ??= out.conditions.all ?? [];
    out.any ??= out.conditions.any ?? [];
    delete out.conditions;
  }
  if (resource === "views" && isObj(out.execution)) {
    out.output ??= outputFromExecution(out.execution);
    delete out.execution;
  }
  return out;
}

function outputFromExecution(e: Json): Json {
  const group = isObj(e.group) ? e.group : null;
  const sort = isObj(e.sort) ? e.sort : null;
  const out: Json = { columns: (Array.isArray(e.columns) ? e.columns : []).map((c) => (isObj(c) ? c.id : c)) };
  const groupBy = group?.id ?? e.group_by;
  const sortBy = sort?.id ?? e.sort_by;
  if (groupBy) {
    out.group_by = groupBy;
    out.group_order = group?.order ?? e.group_order ?? "asc";
  }
  if (sortBy) {
    out.sort_by = sortBy;
    out.sort_order = sort?.order ?? e.sort_order ?? "asc";
  }
  return out;
}

/** Chaves que a Zendesk exige reenviar juntas: mudar uma e omitir a outra apaga a omitida. */
const TOGETHER: Record<string, string[][]> = {
  triggers: [["conditions", "actions"]],
  automations: [["all", "any", "actions"]],
  views: [["all", "any"]],
  slas: [["filter", "policy_metrics"]],
  "group-slas": [["filter", "policy_metrics"]],
  "ticket-forms": [["in_all_brands", "restricted_brand_ids"]],
};
const ALWAYS: Record<string, string[]> = { schedules: ["name", "time_zone"] };

/** Corpo do PUT: só o que mudou, mais os companheiros obrigatórios. */
export function changedPayload(resource: string, initial: Json, draft: Json): Json {
  const before = toWriteShape(resource, initial);
  const after = toWriteShape(resource, draft);
  const keys = new Set(Object.keys(after).filter((k) => stableStringify(after[k]) !== stableStringify(before[k])));
  for (const group of TOGETHER[resource] ?? []) if (group.some((k) => keys.has(k))) group.forEach((k) => k in after && keys.add(k));
  if (keys.size > 0) for (const k of ALWAYS[resource] ?? []) keys.add(k);
  const out: Json = Object.fromEntries([...keys].map((k) => [k, after[k]]));
  // restrição removida = "todos os agentes": precisa ir como null
  if ("restriction" in before && !("restriction" in after)) out.restriction = null;
  return out;
}
