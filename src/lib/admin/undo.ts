import { hasRedactions } from "./changes";
import { writablePayload, type TriggerLayout } from "./api";
import { getResource } from "./resources";
import { changedPayload } from "./rules/shape";

type Json = Record<string, unknown>;
export type ChangeLike = {
  resource: string;
  resourceId: string | null;
  action: "CREATE" | "UPDATE" | "DELETE" | "REORDER" | "BULK" | "TEST";
  before: unknown;
  after: unknown;
  status: "SUCCESS" | "FAILED";
};

export type UndoPlan =
  | { ok: true; kind: "update"; id: string; payload: Json; warning?: string }
  | { ok: true; kind: "recreate"; payload: Json; warning: string }
  | { ok: true; kind: "delete"; id: string; warning?: string }
  | { ok: true; kind: "reorder"; ids: (string | number)[]; warning?: string }
  | { ok: true; kind: "layout"; layout: TriggerLayout; warning?: string }
  | { ok: false; reason: string };

const no = (reason: string): UndoPlan => ({ ok: false, reason });

/** Decide se e como uma alteração pode ser desfeita (função pura). */
export function planUndo(c: ChangeLike): UndoPlan {
  if (c.status !== "SUCCESS") return no("Só alterações concluídas com sucesso podem ser desfeitas.");
  const def = getResource(c.resource);
  if (!def || def.readOnly || def.status !== "ready") return no("Este recurso não permite alterações.");

  switch (c.action) {
    case "UPDATE": {
      if (!c.resourceId || !c.before || typeof c.before !== "object") return no("Sem estado anterior registrado.");
      if (hasRedactions(c.before)) return no("O estado anterior contém campos sensíveis ocultos; não é possível restaurá-lo automaticamente.");
      if (!def.endpoints.update) return no("Este recurso não permite editar.");
      // restaura só o que aquela edição mudou (e o que a Zendesk exige junto)
      const before = c.before as Json;
      const payload = c.after && typeof c.after === "object" ? changedPayload(def.key, c.after as Json, before) : before;
      return { ok: true, kind: "update", id: c.resourceId, payload: writablePayload(payload) };
    }
    case "DELETE": {
      if (!c.before || typeof c.before !== "object") return no("Sem estado anterior registrado.");
      if (hasRedactions(c.before)) return no("O item excluído tinha campos sensíveis ocultos; não é possível recriá-lo automaticamente.");
      if (!def.endpoints.create) return no("Este recurso não permite criar.");
      return {
        ok: true, kind: "recreate", payload: writablePayload(c.before as Json),
        warning: "O item será recriado com um ID NOVO; referências ao ID antigo (regras, integrações) não serão restauradas.",
      };
    }
    case "CREATE": {
      if (!c.resourceId) return no("Sem ID do item criado.");
      if (!def.endpoints.delete) return no("Este recurso não permite excluir (não dá para desfazer a criação).");
      return { ok: true, kind: "delete", id: c.resourceId };
    }
    case "REORDER": {
      const layout = c.before as Partial<TriggerLayout> | null;
      if (Array.isArray(layout?.triggers) && Array.isArray(layout?.categories)) {
        return { ok: true, kind: "layout", layout: { categories: layout.categories, triggers: layout.triggers } };
      }
      const ids = (c.before as { ids?: (string | number)[] } | null)?.ids;
      if (!Array.isArray(ids) || ids.length === 0) return no("Sem ordem anterior registrada.");
      if (!def.endpoints.reorder) return no("Este recurso não permite reordenar.");
      return { ok: true, kind: "reorder", ids };
    }
    case "TEST":
      return no("Um teste de webhook não muda nada para desfazer.");
    default:
      return no("Operações em lote não podem ser desfeitas automaticamente.");
  }
}
