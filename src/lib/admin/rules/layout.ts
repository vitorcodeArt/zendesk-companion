/** Organização dos gatilhos em categorias. Funções puras. */
import type { TriggerLayout } from "../api";

type Json = Record<string, unknown>;
export type Column = { id: string; name: string; triggers: Json[] };

const position = (a: Json, b: Json) => Number(a.position ?? 0) - Number(b.position ?? 0);
export const NO_CATEGORY = "sem-categoria";

export function groupTriggers(categories: Json[], triggers: Json[]): Column[] {
  const columns: Column[] = [...categories].sort(position).map((c) => ({ id: String(c.id), name: String(c.name), triggers: [] }));
  const orphans: Column = { id: NO_CATEGORY, name: "Sem categoria", triggers: [] };
  for (const t of [...triggers].sort(position)) (columns.find((c) => c.id === String(t.category_id)) ?? orphans).triggers.push(t);
  return orphans.triggers.length ? [...columns, orphans] : columns;
}

export function moveItem(columns: Column[], triggerId: string, toColumn: string, index: number): Column[] {
  const item = columns.flatMap((c) => c.triggers).find((t) => String(t.id) === triggerId);
  if (!item || toColumn === NO_CATEGORY) return columns;
  return columns.map((c) => {
    const rest = c.triggers.filter((t) => String(t.id) !== triggerId);
    if (c.id !== toColumn) return { ...c, triggers: rest };
    const at = Math.max(0, Math.min(index, rest.length));
    return { ...c, triggers: [...rest.slice(0, at), item, ...rest.slice(at)] };
  });
}

/** Só o que mudou, no formato do lote `/trigger_categories/jobs`. */
export function buildLayout(before: Column[], after: Column[]): TriggerLayout {
  const real = (cols: Column[]) => cols.filter((c) => c.id !== NO_CATEGORY);
  const order = (cols: Column[]) => real(cols).map((c) => c.id).join(",");
  const categories = order(before) === order(after) ? [] : real(after).map((c, i) => ({ id: c.id, position: i }));
  const places = (cols: Column[]) => new Map(cols.flatMap((c) => c.triggers.map((t, i) => [String(t.id), `${c.id}:${i}`] as const)));
  const old = places(before);
  const triggers = real(after).flatMap((c) =>
    c.triggers.map((t, i) => ({ id: String(t.id), position: i + 1, category_id: c.id })).filter((t, i) => old.get(t.id) !== `${c.id}:${i}`),
  );
  return { categories, triggers };
}
