/** Campos personalizados (ticket, usuário, organização): opções, CSV e onde são usados. Funções puras. */
import { decodeCell, parseCsv, toCsv } from "./csv";

type Json = Record<string, unknown>;
export type FieldOption = Json & { id?: number; name: string; value: string };

export const FIELD_RESOURCES = ["ticket-fields", "user-fields", "organization-fields"];
export const isFieldResource = (r: string) => FIELD_RESOURCES.includes(r);

/** Tipos por recurso. Lista suspensa é `tagger` em ticket e `dropdown` em usuário/organização. */
export function fieldTypes(resource: string): [string, string][] {
  const common: [string, string][] = [
    ["text", "Texto"], ["textarea", "Texto longo"], [resource === "ticket-fields" ? "tagger" : "dropdown", "Lista suspensa"],
    ["multiselect", "Seleção múltipla"], ["checkbox", "Caixa de seleção"], ["date", "Data"], ["integer", "Número inteiro"],
    ["decimal", "Número decimal"], ["regexp", "Expressão regular"], ["lookup", "Relacionamento (lookup)"],
  ];
  return common;
}
export const hasOptions = (type: unknown) => type === "tagger" || type === "dropdown" || type === "multiselect";

export const LOOKUP_TARGETS: [string, string][] = [["zen:user", "Usuário"], ["zen:organization", "Organização"], ["zen:ticket", "Ticket"]];

/** Valor interno ("tag") sugerido a partir do rótulo. */
export const slugTag = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function optionErrors(options: FieldOption[]): string[] {
  const errors: string[] = [];
  if (options.some((o) => !o.name?.trim() || !o.value?.trim())) errors.push("Toda opção precisa de nome e tag.");
  if (options.some((o) => /\s/.test(o.value ?? ""))) errors.push("Tags de opção não podem ter espaços.");
  const dup = options.map((o) => o.value).filter((v, i, all) => v && all.indexOf(v) !== i);
  // a API aceita tag repetida, mas o campo fica impossível de editar depois
  if (dup.length) errors.push(`Tags repetidas: ${[...new Set(dup)].join(", ")}.`);
  return errors;
}

export const optionsToCsv = (options: FieldOption[]) => toCsv([["nome", "tag"], ...options.map((o) => [o.name, o.value])]);

/**
 * Importa "nome,tag". Tag já existente atualiza o nome (mantendo o id); tag nova é acrescentada.
 * Nada é removido: remover opção apaga valores nos tickets e deve ser um ato explícito.
 */
export function importOptions(current: FieldOption[], csv: string): { options: FieldOption[]; added: number; renamed: number } {
  let rows = parseCsv(csv);
  if (/^(nome|name)$/i.test(rows[0]?.[0]?.trim() ?? "")) rows = rows.slice(1);
  const options = [...current];
  let added = 0;
  let renamed = 0;
  for (const r of rows) {
    const name = decodeCell(r[0]?.trim() ?? "");
    const value = decodeCell(r[1]?.trim() ?? "") || slugTag(name);
    if (!name || !value) continue;
    const i = options.findIndex((o) => o.value === value);
    if (i < 0) {
      options.push({ name, value });
      added++;
    } else if (options[i].name !== name) {
      options[i] = { ...options[i], name };
      renamed++;
    }
  }
  return { options, added, renamed };
}

export type UsageSources = { forms?: Json[]; triggers?: Json[]; automations?: Json[]; macros?: Json[]; views?: Json[] };
export type Usage = { kind: string; names: string[] }[];

/** Nomes que as regras usam para referenciar o campo. */
function references(resource: string, field: Json): string[] {
  if (resource === "ticket-fields") return [`custom_fields_${field.id}`, `ticket_fields_${field.id}`];
  const key = String(field.key);
  return resource === "user-fields"
    ? [`user.custom_fields.${key}`, `requester.custom_fields.${key}`]
    : [`organization.custom_fields.${key}`];
}

/** Procura o campo nas regras e formulários já carregados. */
export function findFieldUsage(resource: string, field: Json, sources: UsageSources): Usage {
  const refs = references(resource, field);
  const quoted = refs.map((r) => `"${r}"`);
  const inText = (item: Json) => {
    const text = JSON.stringify(item);
    // placeholders em notificações/comentários também contam
    return quoted.some((q) => text.includes(q)) || refs.some((r) => text.includes(`{{ticket.${r}`) || text.includes(`:${r}.`));
  };
  const id = String(field.id);
  const columns = (view: Json) => {
    const execution = view.execution as { columns?: { id: unknown }[]; group?: { id: unknown }; sort?: { id: unknown } } | undefined;
    const used = [...(execution?.columns ?? []).map((c) => c.id), execution?.group?.id, execution?.sort?.id];
    return used.some((u) => String(u) === id);
  };
  const inForm = (form: Json) =>
    ((form.ticket_field_ids as unknown[] | undefined) ?? []).some((f) => String(f) === id);

  const name = (i: Json) => String(i.title ?? i.name ?? i.id);
  const ticket = resource === "ticket-fields";
  const groups: [string, Json[] | undefined, (i: Json) => boolean][] = [
    ["Formulários", ticket ? sources.forms : undefined, inForm],
    ["Gatilhos", sources.triggers, inText],
    ["Automações", sources.automations, inText],
    ["Macros", sources.macros, inText],
    ["Visualizações", sources.views, (v) => inText(v) || (ticket && columns(v))],
  ];
  return groups.flatMap(([kind, items, test]) => {
    const names = (items ?? []).filter(test).map(name);
    return names.length ? [{ kind, names }] : [];
  });
}

export const describeUsage = (usage: Usage) =>
  usage.map((u) => `${u.kind}: ${u.names.slice(0, 8).join(", ")}${u.names.length > 8 ? ` (+${u.names.length - 8})` : ""}`).join(" · ");
