/** Normaliza as várias formas de `.../definitions` da Zendesk para um único formato. Funções puras. */
type Json = Record<string, unknown>;
export type Option = { value: string | number | boolean; title: string };
export type Operator = { value: string; title: string; terminal?: boolean };
export type FieldDef = { field: string; title: string; group?: string; operators?: Operator[]; values?: Option[] };
export type Definitions = {
  all: FieldDef[];
  any: FieldDef[];
  actions: FieldDef[];
  /** Só visualizações. */
  columns?: Option[];
  groupables?: Option[];
  sortables?: Option[];
};

const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const isScalar = (v: unknown): v is string | number | boolean => ["string", "number", "boolean"].includes(typeof v);

function options(v: unknown): Option[] | undefined {
  const list = Array.isArray(v) ? v : (v as Json | undefined)?.list;
  const out = arr(list)
    .filter((o) => isScalar(o.value) && o.enabled !== false)
    .map((o) => ({ value: o.value as Option["value"], title: String(o.title ?? o.name ?? o.value) }));
  return out.length ? out : undefined;
}

function field(e: Json): FieldDef | null {
  // gatilhos/visualizações usam `subject`; SLAs usam `value` para o nome do campo
  const name = typeof e.subject === "string" ? e.subject : typeof e.value === "string" ? e.value : typeof e.field === "string" ? e.field : null;
  if (!name) return null;
  const ops = arr(e.operators)
    .filter((o) => typeof o.value === "string")
    .map((o) => ({ value: o.value as string, title: String(o.title ?? o.value), terminal: o.terminal === true }));
  return { field: name, title: String(e.title ?? name), group: typeof e.group === "string" ? e.group : undefined, operators: ops.length ? ops : undefined, values: options(e.values) };
}
const fields = (v: unknown) => arr(v).map(field).filter((f): f is FieldDef => f !== null);

export function normalizeDefinitions(raw: unknown): Definitions {
  const d = ((raw as Json | null)?.definitions ?? {}) as Json;
  const all = fields(d.conditions_all ?? d.all);
  // `conditions_any` às vezes vem sem `values`: completa a partir de `all`
  const any = fields(d.conditions_any ?? d.any).map((f) => ({ ...f, values: f.values ?? all.find((a) => a.field === f.field)?.values }));
  const out: Definitions = { all, any, actions: fields(d.actions) };
  const simple = (v: unknown) => options(arr(v).map((o) => ({ value: o.value, title: o.title })));
  if (d.output) out.columns = simple(d.output);
  if (d.groupables) out.groupables = simple(d.groupables);
  if (d.sortables) out.sortables = simple(d.sortables);
  return out;
}

export const TIME_FIELDS = [
  "NEW", "OPEN", "PENDING", "SOLVED", "assigned_at", "updated_at", "requester_updated_at", "assignee_updated_at", "due_date", "until_due_date",
];
const TIME_OPERATORS = ["is", "less_than", "greater_than", "is_business_hours", "less_than_business_hours", "greater_than_business_hours"];
const TRIGGER_ONLY = new Set([
  "subject_includes_word", "comment_includes_word", "current_via_id", "update_type", "comment_is_public",
  "reopens", "replies", "agent_stations", "group_stations", "in_business_hours", "attachment", "cc",
]);
const CHANGE_OPERATORS = new Set(["changed", "value", "value_previous", "not_changed", "not_value", "not_value_previous"]);

/**
 * A referência lista a privacidade do ticket só em gatilhos, mas há automações reais que a usam. Garante que a linha
 * seja desenhada mesmo que as definições de gatilhos não a tragam (ou a tragam sem operador e valores).
 */
function withPrivacy(list: FieldDef[], title: string): FieldDef[] {
  const found = list.find((f) => f.field === "ticket_is_public");
  const def: FieldDef = {
    ...found,
    field: "ticket_is_public",
    title: found?.title ?? title,
    operators: found?.operators?.some((o) => o.value === "is") ? found.operators : [{ value: "is", title: "is" }],
    values: found?.values?.length ? found.values : [{ value: "public", title: "Pública" }, { value: "private", title: "Privada" }],
  };
  return found ? list.map((f) => (f === found ? def : f)) : [...list, def];
}

/**
 * A Zendesk não tem `automations/definitions`: partimos das definições de gatilhos, tiramos o que só existe em
 * gatilhos (eventos/mudanças) e acrescentamos as condições de tempo (referência de condições).
 */
export function automationDefinitions(trigger: Definitions, timeLabels: Record<string, string>): Definitions {
  const clean = (list: FieldDef[]) =>
    list
      .filter((f) => !TRIGGER_ONLY.has(f.field) && !TIME_FIELDS.includes(f.field))
      .map((f) => ({ ...f, operators: f.operators?.filter((o) => !CHANGE_OPERATORS.has(o.value)) }));
  const time: FieldDef[] = TIME_FIELDS.map((name) => ({
    field: name,
    title: timeLabels[name] ?? name,
    group: "time",
    operators: TIME_OPERATORS.map((value) => ({ value, title: value })),
  }));
  // condições de tempo só valem em "todas"
  const privacy = "Privacidade do ticket";
  return { all: [...time, ...withPrivacy(clean(trigger.all), privacy)], any: withPrivacy(clean(trigger.any), privacy), actions: trigger.actions };
}

export type Lookups = { groups?: Option[]; agents?: Option[]; statuses?: Option[] };

/** Preenche selects de grupo/usuário/status quando a definição não traz a lista. */
export function withLookups(defs: Definitions, l: Lookups): Definitions {
  const by: Record<string, Option[] | undefined> = { group_id: l.groups, assignee_id: l.agents, requester_id: undefined, custom_status_id: l.statuses };
  const fill = (list: FieldDef[]) => list.map((f) => (f.values || !by[f.field]?.length ? f : { ...f, values: by[f.field] }));
  return { ...defs, all: fill(defs.all), any: fill(defs.any), actions: fill(defs.actions) };
}

export const VIEW_COLUMNS: Option[] = [
  ["nice_id", "ID"], ["description", "Assunto"], ["status", "Categoria de status"], ["custom_status_id", "Status do ticket"], ["priority", "Prioridade"],
  ["type", "Tipo"], ["requester", "Solicitante"], ["submitter", "Remetente"], ["assignee", "Atribuído"], ["group", "Grupo"], ["organization", "Organização"],
  ["created", "Solicitado"], ["updated", "Atualizado"], ["updated_requester", "Atualização do solicitante"], ["updated_assignee", "Atualização do atribuído"],
  ["assigned", "Atribuído em"], ["solved", "Resolvido"], ["due_date", "Vencimento"], ["satisfaction_score", "Satisfação"], ["brand", "Marca"], ["ticket_form", "Formulário"],
].map(([value, title]) => ({ value, title }));
