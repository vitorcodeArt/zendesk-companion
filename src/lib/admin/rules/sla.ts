/** Metas de SLA. A API usa uma lista plana {priority, metric, target, business_hours}; as demais chaves são preservadas. */
type Json = Record<string, unknown>;
export type Metric = Json & { priority?: string; metric?: string; target?: number; target_in_seconds?: number; business_hours?: boolean };

export const PRIORITIES = [["urgent", "Urgente"], ["high", "Alta"], ["normal", "Normal"], ["low", "Baixa"]] as const;
export const SLA_METRICS = [
  ["first_reply_time", "Primeira resposta"], ["next_reply_time", "Próxima resposta"], ["total_resolution_time", "Resolução total"],
  ["requester_wait_time", "Espera do solicitante"], ["agent_work_time", "Trabalho do agente"],
  ["periodic_update_time", "Atualização periódica"], ["pausable_update_time", "Atualização (pausável)"],
] as const;
export const GROUP_SLA_METRICS = [["group_ownership_time", "Tempo com o grupo"]] as const;

/** SLA de conta grava `target` em minutos; SLA de grupo, em segundos (exemplos da referência). */
const unit = (resource: string) => (resource === "group-slas" ? 60 : 1);

const same = (m: Metric, priority: string, metric: string) => m.priority === priority && m.metric === metric;

export function getTarget(list: Metric[], resource: string, priority: string, metric: string) {
  const m = list.find((x) => same(x, priority, metric));
  if (!m) return null;
  const minutes = typeof m.target_in_seconds === "number" ? m.target_in_seconds / 60 : typeof m.target === "number" ? m.target / unit(resource) : null;
  return { minutes, businessHours: Boolean(m.business_hours) };
}

export function setTarget(list: Metric[], resource: string, priority: string, metric: string, patch: { minutes?: number | null; businessHours?: boolean }): Metric[] {
  const i = list.findIndex((x) => same(x, priority, metric));
  if (patch.minutes === null) return i < 0 ? list : list.filter((_, j) => j !== i);
  const next: Metric = i < 0 ? { priority, metric, target: 0, business_hours: false } : { ...list[i] };
  if (patch.minutes !== undefined) {
    next.target = patch.minutes * unit(resource);
    delete next.target_in_seconds; // evita conflito com o valor antigo
  }
  if (patch.businessHours !== undefined) next.business_hours = patch.businessHours;
  return i < 0 ? [...list, next] : list.map((x, j) => (j === i ? next : x));
}
