/** Filas do encaminhamento omnichannel (somente leitura): normalização e texto. Funções puras. */
import type { Definitions } from "./rules/definitions";
import { describeCondition } from "./rules/describe";
import type { Row } from "./rules/model";

type Json = Record<string, unknown>;

export type Subqueue = { name: string; percentage: number | null; priority: number | null; primary: string[]; secondary: string[] };
export type Queue = {
  id: string;
  name: string;
  description: string;
  order: number | null;
  priority: number | null;
  all: string[];
  any: string[];
  primary: string[];
  secondary: string[];
  /** Filas por porcentagem (plano Enterprise): os grupos ficam nas subfilas. */
  subqueues: Subqueue[];
};

const num = (v: unknown) => (typeof v === "number" ? v : null);
const list = (v: unknown, key: string): Json[] => {
  const inner = Array.isArray(v) ? v : (v as Json | null | undefined)?.[key];
  return Array.isArray(inner) ? (inner as Json[]) : [];
};
const groupNames = (v: unknown) => list(v, "groups").map((g) => String(g.name ?? g.id));

/** Na ordem em que a Zendesk avalia. */
export function readQueues(items: Json[], defs?: Definitions): Queue[] {
  return items
    .map((i) => {
      const definition = (i.definition ?? {}) as { all?: Row[]; any?: Row[] };
      return {
        id: String(i.id),
        name: String(i.name ?? i.id),
        description: String(i.description ?? ""),
        order: num(i.order),
        priority: num(i.priority),
        all: (definition.all ?? []).map((r) => describeCondition(r, defs?.all)),
        any: (definition.any ?? []).map((r) => describeCondition(r, defs?.any)),
        primary: groupNames(i.primary_groups),
        secondary: groupNames(i.secondary_groups),
        subqueues: list(i.subqueues, "subqueues").map((s) => ({
          name: String(s.name ?? s.id),
          percentage: num(s.percentage),
          priority: num(s.priority),
          primary: groupNames(s.primary_groups),
          secondary: groupNames(s.secondary_groups),
        })),
      };
    })
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
}

const groupsText = (primary: string[], secondary: string[]) =>
  `grupos principais: ${primary.join(", ") || "nenhum"}${secondary.length ? `; secundários: ${secondary.join(", ")}` : ""}`;

export function queuesText(queues: Queue[]): string {
  return queues
    .map((q, i) =>
      [
        `${i + 1}. **${q.name}** (id ${q.id}${q.priority === null ? "" : `, prioridade ${q.priority}`})`,
        ...(q.description ? [`   ${q.description}`] : []),
        ...(q.all.length ? [`   - Todas: ${q.all.join(" E ")}`] : []),
        ...(q.any.length ? [`   - Pelo menos uma: ${q.any.join(" OU ")}`] : []),
        ...(q.subqueues.length
          ? q.subqueues.map((s) => `   - Subfila ${s.name} (${s.percentage ?? "?"}%): ${groupsText(s.primary, s.secondary)}`)
          : [`   - ${groupsText(q.primary, q.secondary)}`]),
      ].join("\n"),
    )
    .join("\n");
}
