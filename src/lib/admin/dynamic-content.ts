/** Conteúdo dinâmico: placeholder e onde ele é usado. Funções puras. */
type Json = Record<string, unknown>;
export type Variant = { id?: number; locale_id: number; content: string; default?: boolean; active?: boolean };

/** `{{dc.nome}}`: o da API quando existe; senão, derivado do nome como a Zendesk faz. */
export function placeholderOf(item: Json): string {
  if (typeof item.placeholder === "string" && item.placeholder) return item.placeholder;
  const slug = String(item.name ?? "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
  return slug ? `{{dc.${slug}}}` : "";
}

/** Procura o placeholder (com ou sem espaços e filtros Liquid) nas regras já carregadas. */
export function findPlaceholderUsage(placeholder: string, sources: Record<string, Json[] | undefined>): { kind: string; names: string[] }[] {
  const key = placeholder.replace(/[{}\s]/g, "");
  if (!key.startsWith("dc.")) return [];
  const pattern = new RegExp(`\\{\\{\\s*${key.replace(/[.*+?^$()|[\]\\]/g, "\\$&")}\\s*(\\||\\}\\})`);
  return Object.entries(sources).flatMap(([kind, items]) => {
    const names = (items ?? []).filter((i) => pattern.test(JSON.stringify(i))).map((i) => String(i.title ?? i.name ?? i.id));
    return names.length ? [{ kind, names }] : [];
  });
}

export function variantErrors(variants: Variant[]): string[] {
  const errors: string[] = [];
  if (!variants.length) errors.push("Adicione pelo menos uma variante.");
  if (variants.some((v) => !v.locale_id)) errors.push("Escolha o idioma de cada variante.");
  if (variants.some((v) => !String(v.content ?? "").trim())) errors.push("Há variante sem conteúdo.");
  if (new Set(variants.map((v) => v.locale_id)).size !== variants.length) errors.push("Há idiomas repetidos.");
  if (variants.length && variants.filter((v) => v.default).length !== 1) errors.push("Marque exatamente uma variante como padrão.");
  if (variants.some((v) => v.default && v.active === false)) errors.push("A variante padrão precisa estar ativa.");
  return errors;
}
