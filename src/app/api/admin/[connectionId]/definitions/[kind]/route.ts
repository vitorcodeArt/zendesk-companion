import { NextRequest } from "next/server";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";
import { AdminHttpError } from "@/lib/admin/errors";
import { automationDefinitions, normalizeDefinitions, withLookups, type Option } from "@/lib/admin/rules/definitions";
import { FIELD_LABELS } from "@/lib/admin/rules/labels";

const PATHS: Record<string, string> = {
  triggers: "/api/v2/triggers/definitions",
  automations: "/api/v2/triggers/definitions", // não existe automations/definitions
  macros: "/api/v2/macros/definitions",
  views: "/api/v2/views/definitions",
  slas: "/api/v2/slas/policies/definitions",
  "group-slas": "/api/v2/group_slas/policies/definitions",
};

type Json = Record<string, unknown>;

/** Lista auxiliar para os selects; falha vira lista vazia (o construtor aceita texto livre). */
async function lookup(conn: ZendeskConnection, path: string, key: string, title: string): Promise<Option[]> {
  try {
    const body = await zendeskJson<Record<string, Json[]>>(conn, path);
    return (body[key] ?? []).map((i) => ({ value: String(i.id), title: String(i[title] ?? i.id) }));
  } catch {
    return [];
  }
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/definitions/[kind]">) {
  try {
    const { connectionId, kind } = await ctx.params;
    const { conn } = await adminContext(connectionId);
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
    return adminJson({ definitions: withLookups(definitions, { groups, agents, statuses }), groups });
  } catch (err) {
    return adminError(err);
  }
}
