/** Backup da configuração da instância (sem usuários e sem segredos) e comparação entre dois backups. */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { listAll, showItem } from "./api";
import { redactSecrets } from "./changes";
import { stableStringify } from "./diff";
import { toAdminError } from "./errors";
import { getResource } from "./resources";

type Json = Record<string, unknown>;

export const SNAPSHOT_RESOURCES = [
  "triggers", "trigger-categories", "automations", "macros", "views", "slas", "group-slas", "schedules",
  "ticket-fields", "user-fields", "organization-fields", "ticket-forms", "custom-statuses", "groups", "dynamic-content", "queues",
];
const MAX_PAGES = 30; // até ~3.000 itens por recurso

export type SnapshotData = {
  subdomain: string;
  takenAt: string;
  resources: Record<string, Json[]>;
  /** Recursos que não puderam ser lidos (plano, permissão) ou vieram incompletos. */
  warnings: Record<string, string>;
};

export async function takeSnapshot(conn: ZendeskConnection, now = new Date()): Promise<SnapshotData> {
  const data: SnapshotData = { subdomain: conn.subdomain, takenAt: now.toISOString(), resources: {}, warnings: {} };
  // um recurso por vez, para não estourar o limite de requisições da Zendesk
  for (const key of SNAPSHOT_RESOURCES) {
    const def = getResource(key)!;
    try {
      const { items, truncated } = await listAll(conn, def, MAX_PAGES);
      // intervalos vêm na lista; feriados só no item completo
      const full = key === "schedules" ? await Promise.all(items.map((i) => showItem(conn, def, String(i.id)))) : items;
      data.resources[key] = redactSecrets(full);
      if (truncated) data.warnings[key] = "lista incompleta";
    } catch (err) {
      data.warnings[key] = toAdminError(err).message;
    }
  }
  if (Object.keys(data.resources).length === 0) throw new Error("Nenhum recurso pôde ser lido.");
  return data;
}

export const summarize = (data: SnapshotData) => ({
  counts: Object.fromEntries(Object.entries(data.resources).map(([k, v]) => [k, v.length])),
  warnings: data.warnings,
});

/** Mudam sozinhos e só fariam ruído na comparação. */
const VOLATILE = /^(updated_at|created_at|url|usage_.*|updated_by_id)$/;
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Json).filter(([k]) => !VOLATILE.test(k)).map(([k, v]) => [k, stable(v)]));
  }
  return value;
}

export type ResourceDiff = {
  resource: string;
  label: string;
  added: { id: string; title: string; after: unknown }[];
  removed: { id: string; title: string; before: unknown }[];
  changed: { id: string; title: string; before: unknown; after: unknown }[];
  /** Falta o recurso num dos lados: não dá para comparar. */
  skipped?: string;
};

export function diffSnapshots(a: SnapshotData, b: SnapshotData): ResourceDiff[] {
  return SNAPSHOT_RESOURCES.map((resource) => {
    const def = getResource(resource)!;
    const out: ResourceDiff = { resource, label: def.label, added: [], removed: [], changed: [] };
    const before = a.resources[resource];
    const after = b.resources[resource];
    if (!before || !after) return { ...out, skipped: "Não foi lido em um dos backups." };
    const title = (i: Json) => String(i[def.titleKey] ?? i[def.idKey]);
    const old = new Map(before.map((i) => [String(i[def.idKey]), i]));
    for (const item of after) {
      const id = String(item[def.idKey]);
      const previous = old.get(id);
      if (!previous) out.added.push({ id, title: title(item), after: stable(item) });
      else if (stableStringify(stable(previous)) !== stableStringify(stable(item))) {
        out.changed.push({ id, title: title(item), before: stable(previous), after: stable(item) });
      }
      old.delete(id);
    }
    for (const [id, item] of old) out.removed.push({ id, title: title(item), before: stable(item) });
    return out;
  }).filter((d) => d.skipped || d.added.length || d.removed.length || d.changed.length);
}
