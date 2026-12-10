/** Definições de condições/ações de uma regra, com as listas de grupos, agentes e status da instância. */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError } from "./errors";
import { automationDefinitions, normalizeDefinitions, withLookups, type Option } from "./rules/definitions";
import { FIELD_LABELS } from "./rules/labels";

type Json = Record<string, unknown>;

const PATHS: Record<string, string> = {
  triggers: "/api/v2/triggers/definitions",
  automations: "/api/v2/triggers/definitions", // não existe automations/definitions
  macros: "/api/v2/macros/definitions",
  views: "/api/v2/views/definitions",
  queues: "/api/v2/queues/definitions",
  slas: "/api/v2/slas/policies/definitions",
  "group-slas": "/api/v2/group_slas/policies/definitions",
};
export const hasDefinitions = (resource: string) => resource in PATHS;

/** Lista auxiliar para os selects; falha vira lista vazia (o construtor aceita texto livre). */
async function lookup(conn: ZendeskConnection, path: string, key: string, title: string): Promise<Option[]> {
  try {
    const body = await zendeskJson<Record<string, Json[]>>(conn, path);
    return (body[key] ?? []).map((i) => ({ value: String(i.id), title: String(i[title] ?? i.id) }));
  } catch {
    return [];
  }
}

export async function loadDefinitions(conn: ZendeskConnection, kind: string) {
  const path = PATHS[kind];
  if (!path) throw new AdminHttpError(404, "Definições inexistentes.");
  const [raw, groups, agents, statuses] = await Promise.all([
    zendeskJson<unknown>(conn, path),
    lookup(conn, "/api/v2/groups?per_page=100", "groups", "name"),
    lookup(conn, "/api/v2/users?role[]=agent&role[]=admin&per_page=100", "users", "name"),
    lookup(conn, "/api/v2/custom_statuses", "custom_statuses", "agent_label"),
  ]);
  let definitions = normalizeDefinitions(raw);
  if (kind === "automations") definitions = automationDefinitions(definitions, FIELD_LABELS);
  return { definitions: withLookups(definitions, { groups, agents, statuses }), groups };
}
