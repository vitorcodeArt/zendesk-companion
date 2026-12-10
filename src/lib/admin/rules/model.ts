/**
 * Estado do construtor de condições/ações. Cada linha É o próprio objeto do JSON: o editor só altera as chaves
 * que o usuário mexe, então nada se perde na ida e volta JSON ↔ UI. Funções puras.
 */
import type { FieldDef } from "./definitions";

type Json = Record<string, unknown>;
export type Row = Json;
export type ConditionGroup = "all" | "any";

const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const asRows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

/** Onde cada recurso guarda all/any no formato de gravação. */
const CONTAINER: Record<string, "conditions" | "filter" | "definition" | null> = {
  queues: "definition", triggers: "conditions", automations: null, views: null, slas: "filter", "group-slas": "filter",
};
export const hasConditions = (resource: string) => resource in CONTAINER;
export const hasActions = (resource: string) => resource === "triggers" || resource === "automations" || resource === "macros";

export function getConditions(item: Json, resource: string): Record<ConditionGroup, Row[]> {
  const key = CONTAINER[resource];
  // aceita também o formato de leitura (`conditions`), usado nas tabelas
  const box = key ? item[key] : isObj(item.conditions) ? item.conditions : item;
  const c = isObj(box) ? box : {};
  return { all: asRows(c.all), any: asRows(c.any) };
}

export function setConditions(item: Json, resource: string, group: ConditionGroup, rows: Row[]): Json {
  const key = CONTAINER[resource];
  if (!key) return { ...item, [group]: rows };
  const box = isObj(item[key]) ? (item[key] as Json) : {};
  return { ...item, [key]: { ...box, [group]: rows } };
}

export const getActions = (item: Json): Row[] => asRows(item.actions);
export const setActions = (item: Json, rows: Row[]): Json => ({ ...item, actions: rows });

export const replaceAt = <T>(list: T[], i: number, v: T) => list.map((x, j) => (j === i ? v : x));
export const removeAt = <T>(list: T[], i: number) => list.filter((_, j) => j !== i);

const scalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);

/** O construtor sabe desenhar esta linha? Se não, ela aparece como JSON (sem bloquear a edição). */
export function canRender(row: unknown, defs: FieldDef[]): boolean {
  if (!isObj(row) || typeof row.field !== "string") return false;
  const def = defs.find((d) => d.field === row.field);
  if (!def) return false;
  if (def.operators?.length && row.operator !== undefined && !def.operators.some((o) => o.value === row.operator)) return false;
  const v = row.value;
  return v === undefined || scalar(v) || (Array.isArray(v) && v.every(scalar));
}

export const isTerminal = (def: FieldDef | undefined, operator: unknown) =>
  Boolean(def?.operators?.find((o) => o.value === operator)?.terminal);

const NOTIFICATION_PARTS: Record<string, string[]> = {
  notification_user: ["Destinatário", "Assunto", "Mensagem"],
  notification_group: ["Grupo", "Assunto", "Mensagem"],
  notification_sms_user: ["Destinatário", "Número de origem", "Mensagem"],
  notification_sms_group: ["Grupo", "Número de origem", "Mensagem"],
  notification_target: ["Destino", "Mensagem"],
  notification_webhook: ["Webhook", "Corpo"],
};
export const tupleLabels = (field: string): string[] | null => NOTIFICATION_PARTS[field] ?? null;

function defaultValue(def: FieldDef | undefined): unknown {
  if (def && tupleLabels(def.field)) return tupleLabels(def.field)!.map(() => "");
  return def?.values?.[0]?.value ?? "";
}

/** Trocar o campo reinicia operador e valor (os antigos não fazem sentido no novo campo). */
export function newRow(def: FieldDef, withOperator: boolean): Row {
  if (!withOperator) return { field: def.field, value: defaultValue(def) };
  const operator = def.operators?.[0]?.value ?? "is";
  return isTerminal(def, operator) ? { field: def.field, operator } : { field: def.field, operator, value: defaultValue(def) };
}

export function changeOperator(row: Row, operator: string, def: FieldDef | undefined): Row {
  const next: Row = { ...row, operator };
  if (isTerminal(def, operator)) delete next.value;
  else if (next.value === undefined) next.value = defaultValue(def);
  return next;
}
