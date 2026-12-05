import { zendeskJson, type ConnectionAuth } from "./client";
import { ZendeskAuthError } from "./errors";

export type StatusInfo = { label: string; category: string };

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; map: Map<number, StatusInfo> }>();

/**
 * Status personalizados da Zendesk (id → rótulo do agente + categoria).
 * Contas sem o recurso (ou sem permissão) devolvem mapa vazio: a UI cai nos 4 status padrão.
 */
export async function getCustomStatuses(conn: ConnectionAuth): Promise<Map<number, StatusInfo>> {
  const hit = cache.get(conn.id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.map;
  const map = new Map<number, StatusInfo>();
  try {
    const res = await zendeskJson<{
      custom_statuses?: { id: number; status_category: string; agent_label: string; active?: boolean }[];
    }>(conn, "/api/v2/custom_statuses.json");
    for (const s of res.custom_statuses ?? []) {
      map.set(s.id, { label: s.agent_label, category: s.status_category });
    }
  } catch (err) {
    if (err instanceof ZendeskAuthError) throw err;
    // 403/404 etc.: recurso indisponível nesta conta
  }
  cache.set(conn.id, { at: Date.now(), map });
  return map;
}
