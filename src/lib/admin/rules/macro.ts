/** Categoria de macro é o prefixo do título separado por "::"; restrição é `restriction`. */
type Json = Record<string, unknown>;

export function splitTitle(title: string): { category: string; name: string } {
  const i = title.lastIndexOf("::");
  return i < 0 ? { category: "", name: title } : { category: title.slice(0, i), name: title.slice(i + 2) };
}
export const joinTitle = (category: string, name: string) => (category ? `${category}::${name}` : name);

export type RestrictionMode = "all" | "groups" | "me" | "other";

export function readRestriction(item: Json, myUserId: string | null): { mode: RestrictionMode; groupIds: number[] } {
  const r = item.restriction as { type?: string; id?: number; ids?: number[] } | null | undefined;
  if (!r) return { mode: "all", groupIds: [] };
  if (r.type === "Group") return { mode: "groups", groupIds: (r.ids?.length ? r.ids : r.id ? [r.id] : []).map(Number) };
  return { mode: String(r.id) === myUserId ? "me" : "other", groupIds: [] };
}

export function writeRestriction(item: Json, mode: "all" | "groups" | "me", opts: { groupIds?: number[]; myUserId?: string | null }): Json {
  if (mode === "all") return { ...item, restriction: null };
  if (mode === "me") return { ...item, restriction: { type: "User", id: Number(opts.myUserId) } };
  const ids = opts.groupIds ?? [];
  return { ...item, restriction: { type: "Group", id: ids[0], ids } };
}
