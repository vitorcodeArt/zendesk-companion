import type { NormalizedTicket, Priority, SlaMetric } from "./types";

export type StatusMap = Map<number, { label: string; category: string }>;

export const STANDARD_STATUS_LABELS: Record<string, string> = {
  new: "Novo", open: "Aberto", pending: "Pendente", hold: "Em espera", solved: "Resolvido", closed: "Fechado",
};

type RawMetric = { breach_at?: string | null; stage?: string; metric?: string };
export type RawTicket = {
  id: number;
  subject?: string | null;
  raw_subject?: string | null;
  description?: string | null;
  status: string;
  custom_status_id?: number | null;
  priority?: string | null;
  requester_id?: number | null;
  organization_id?: number | null;
  brand_id?: number | null;
  via?: { channel?: string | null };
  tags?: string[];
  created_at: string;
  updated_at: string;
  slas?: { policy_metrics?: RawMetric[] };
};
export type RawUser = { id: number; name?: string; email?: string };
export type RawOrg = { id: number; name?: string };

const OPEN_STATUSES = new Set(["new", "open", "pending", "hold"]);
const PRIORITIES = new Set(["urgent", "high", "normal", "low"]);

export function pickSla(t: RawTicket): { slaBreachAt: string | null; slaPaused: boolean } {
  const pending = (t.slas?.policy_metrics ?? []).filter((m) => m.stage !== "achieved");
  const active = pending.filter((m) => m.stage !== "paused" && m.breach_at);
  if (active.length > 0) {
    const earliest = active.map((m) => m.breach_at as string).sort()[0];
    return { slaBreachAt: earliest, slaPaused: false };
  }
  return { slaBreachAt: null, slaPaused: pending.length > 0 && pending.every((m) => m.stage === "paused") };
}

export function slaMetricsOf(t: RawTicket): SlaMetric[] {
  return (t.slas?.policy_metrics ?? []).map((m) => ({
    metric: m.metric ?? "unknown",
    stage: m.stage ?? "active",
    breachAt: m.breach_at ?? null,
  }));
}

type Ctx = { connectionId: string; subdomain: string };

export function normalizeTicket(
  t: RawTicket,
  userById: Map<number, RawUser>,
  orgById: Map<number, RawOrg>,
  ctx: Ctx,
  statuses: StatusMap = new Map(),
): NormalizedTicket {
  const custom = t.custom_status_id != null ? statuses.get(t.custom_status_id) : undefined;
  const user = t.requester_id != null ? userById.get(t.requester_id) : undefined;
  const org = t.organization_id != null ? orgById.get(t.organization_id) : undefined;
  return {
    key: `${ctx.connectionId}:${t.id}`,
    id: t.id,
    subject: (t.subject ?? t.raw_subject ?? "").trim() || "(sem assunto)",
    status: t.status,
    statusKey: custom ? `cs:${t.custom_status_id}` : t.status,
    statusLabel: custom?.label ?? STANDARD_STATUS_LABELS[t.status] ?? t.status,
    priority: (t.priority && PRIORITIES.has(t.priority) ? t.priority : null) as Priority,
    requesterName: user?.name ?? "Solicitante desconhecido",
    requesterEmail: user?.email ?? null,
    organizationId: t.organization_id ?? null,
    brandId: t.brand_id ?? null,
    channel: t.via?.channel ?? null,
    organizationName: org?.name ?? null,
    description: (t.description ?? "").slice(0, 2000),
    tags: t.tags ?? [],
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    ...pickSla(t),
    url: `https://${ctx.subdomain}.zendesk.com/agent/tickets/${t.id}`,
  };
}

export function normalizeTickets(
  raw: RawTicket[],
  users: RawUser[],
  orgs: RawOrg[],
  ctx: Ctx,
  statuses: StatusMap = new Map(),
): NormalizedTicket[] {
  const userById = new Map(users.map((u) => [u.id, u]));
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  return raw.filter((t) => OPEN_STATUSES.has(t.status)).map((t) => normalizeTicket(t, userById, orgById, ctx, statuses));
}
