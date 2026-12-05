import type { NormalizedTicket, Priority, SlaMetric } from "./types";

export type Filter = "breached" | "risk" | "stale" | "waiting";
export type SortKey = "score" | "sla" | "stale";

export const RISK_WINDOW_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const FILTERS: Filter[] = ["breached", "risk", "stale", "waiting"];
export const isFilter = (v: string | null): v is Filter => FILTERS.includes(v as Filter);

export const filterTitle: Record<Filter | "all", string> = {
  all: "Tickets em aberto",
  breached: "SLA estourado",
  risk: "SLA em risco",
  stale: "Sem atualizar há muitos dias",
  waiting: "Cliente aguardando",
};

export const priorityMeta: Record<NonNullable<Priority> | "none", { label: string; dot: string; text: string }> = {
  urgent: { label: "Urgente", dot: "bg-danger-fg", text: "text-danger-fg" },
  high: { label: "Alta", dot: "bg-warning-fg", text: "text-warning-fg" },
  normal: { label: "Normal", dot: "bg-info-fg", text: "text-info-fg" },
  low: { label: "Baixa", dot: "bg-muted", text: "text-muted" },
  none: { label: "Sem prioridade", dot: "bg-muted", text: "text-muted" },
};
export const priorityOf = (p: Priority) => priorityMeta[p ?? "none"];

export type SlaInfo =
  | { state: "breached"; ms: number }
  | { state: "risk" | "ok"; ms: number }
  | { state: "paused" | "none" };

export function slaInfo(t: NormalizedTicket, now: number): SlaInfo {
  if (t.slaBreachAt) {
    const ms = new Date(t.slaBreachAt).getTime() - now;
    if (ms < 0) return { state: "breached", ms: -ms };
    return { state: ms <= RISK_WINDOW_MS ? "risk" : "ok", ms };
  }
  return { state: t.slaPaused ? "paused" : "none" };
}

export function formatDuration(ms: number): string {
  const min = Math.max(1, Math.floor(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ${String(min % 60).padStart(2, "0")}min`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function slaLabel(s: SlaInfo): string {
  switch (s.state) {
    case "breached": return `Estourado há ${formatDuration(s.ms)}`;
    case "risk":
    case "ok": return `Estoura em ${formatDuration(s.ms)}`;
    case "paused": return "Pausado (pendente)";
    default: return "Sem SLA";
  }
}

export type AdherenceRules = { warnDays: number; criticalDays: number; businessDays: boolean };
export const DEFAULT_RULES: AdherenceRules = { warnDays: 2, criticalDays: 4, businessDays: false };

/** Dias decorridos entre dois instantes; com `businessDays`, sábados e domingos não contam. */
export function elapsedDays(from: number, to: number, businessDays: boolean): number {
  const total = Math.max(0, Math.floor((to - from) / DAY_MS));
  if (!businessDays) return total;
  let count = 0;
  for (let i = 1; i <= Math.min(total, 366); i++) {
    const dow = new Date(from + i * DAY_MS).getDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

export const staleDays = (t: NormalizedTicket, now: number, rules: AdherenceRules = DEFAULT_RULES) =>
  elapsedDays(new Date(t.updatedAt).getTime(), now, rules.businessDays);

export type AdherenceTone = "success" | "warning" | "danger";
export const adherenceTone = (days: number, rules: AdherenceRules = DEFAULT_RULES): AdherenceTone =>
  days >= rules.criticalDays ? "danger" : days >= rules.warnDays ? "warning" : "success";

/** Aproximação: ticket new/open está aguardando resposta do agente. */
export const isWaiting = (t: NormalizedTicket) => t.status === "new" || t.status === "open";

export function matchesFilter(t: NormalizedTicket, f: Filter, now: number, rules: AdherenceRules = DEFAULT_RULES): boolean {
  switch (f) {
    case "breached": return slaInfo(t, now).state === "breached";
    case "risk": return slaInfo(t, now).state === "risk";
    case "stale": return staleDays(t, now, rules) >= rules.criticalDays;
    case "waiting": return isWaiting(t);
  }
}

export function counts(tickets: NormalizedTicket[], now: number, rules: AdherenceRules = DEFAULT_RULES) {
  return {
    open: tickets.length,
    breached: tickets.filter((t) => matchesFilter(t, "breached", now)).length,
    risk: tickets.filter((t) => matchesFilter(t, "risk", now)).length,
    stale: tickets.filter((t) => matchesFilter(t, "stale", now, rules)).length,
    waiting: tickets.filter((t) => matchesFilter(t, "waiting", now)).length,
  };
}

const PRIORITY_POINTS: Record<string, number> = { urgent: 30, high: 20, normal: 10, low: 0, none: 5 };

/** Score 0–100: prioridade (até 30) + SLA (até 40) + dias sem atualizar (até 30). */
export function score(t: NormalizedTicket, now: number, rules: AdherenceRules = DEFAULT_RULES): number {
  const sla = slaInfo(t, now);
  const slaPts =
    sla.state === "breached" ? 40 : sla.state === "risk" ? 25 : sla.state === "ok" && sla.ms <= 8 * 3600_000 ? 10 : 0;
  const total = PRIORITY_POINTS[t.priority ?? "none"] + slaPts + Math.min(staleDays(t, now, rules), 5) * 6;
  return Math.min(100, total);
}

export function sortTickets(list: NormalizedTicket[], key: SortKey, now: number, rules: AdherenceRules = DEFAULT_RULES): NormalizedTicket[] {
  const out = [...list];
  if (key === "score") out.sort((a, b) => score(b, now, rules) - score(a, now, rules) || a.id - b.id);
  else if (key === "stale") out.sort((a, b) => staleDays(b, now, rules) - staleDays(a, now, rules) || a.id - b.id);
  else {
    const at = (t: NormalizedTicket) => (t.slaBreachAt ? new Date(t.slaBreachAt).getTime() : Infinity);
    out.sort((a, b) => at(a) - at(b) || a.id - b.id);
  }
  return out;
}

/** Busca por assunto, solicitante ou #id. */
export function matchesSearch(t: NormalizedTicket, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  if (!q) return true;
  return (
    String(t.id).includes(q) ||
    t.subject.toLowerCase().includes(q) ||
    t.requesterName.toLowerCase().includes(q)
  );
}

export function formatAgo(ms: number): string {
  const min = Math.floor(ms / 60_000);
  return min < 1 ? "agora" : `há ${min} min`;
}

export type SlaCard =
  | { state: "achieved" | "paused" | "none" }
  | { state: "breached" | "risk" | "active"; ms: number };

/** Estado de uma métrica de SLA individual (cartões da seção SLA). */
export function slaCardState(m: SlaMetric | undefined, now: number): SlaCard {
  if (!m) return { state: "none" };
  if (m.stage === "achieved") return { state: "achieved" };
  if (m.stage === "paused" || !m.breachAt) return { state: "paused" };
  const ms = new Date(m.breachAt).getTime() - now;
  if (ms < 0) return { state: "breached", ms: -ms };
  return { state: ms <= RISK_WINDOW_MS ? "risk" : "active", ms };
}

/** "Resolução" usa requester_wait_time (ou agent_work_time se não houver). */
export function pickSlaMetrics(metrics: SlaMetric[]) {
  const by = (name: string) => metrics.find((m) => m.metric === name);
  return {
    first: by("first_reply_time"),
    next: by("next_reply_time"),
    resolution: by("requester_wait_time") ?? by("agent_work_time"),
  };
}

export function relativeTime(iso: string | null, now: number): string {
  if (!iso) return "—";
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} ${d === 1 ? "dia" : "dias"}`;
}

/** Cliente escreveu depois da nossa última resposta pública (ou nunca respondemos). */
export function customerWaiting(lastAgent: string | null, lastRequester: string | null): boolean {
  if (!lastRequester) return false;
  return !lastAgent || new Date(lastRequester).getTime() > new Date(lastAgent).getTime();
}

/** "Hoje, 10:12" · "Ontem, 18:40" · "03/12, 09:05" */
export function noteDate(iso: string, now: number): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const startOf = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
  const diff = Math.round((startOf(now) - startOf(d.getTime())) / DAY_MS);
  if (diff === 0) return `Hoje, ${time}`;
  if (diff === 1) return `Ontem, ${time}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${time}`;
}

export type StatusOption = { key: string; label: string; count: number };

const CATEGORY_ORDER = ["new", "open", "pending", "hold"];

/** Status presentes nos tickets (padrão + personalizados), ordenados por categoria e com contagem. */
export function statusOptions(tickets: NormalizedTicket[]): StatusOption[] {
  const byKey = new Map<string, StatusOption & { category: string }>();
  for (const t of tickets) {
    const cur = byKey.get(t.statusKey);
    if (cur) cur.count++;
    else byKey.set(t.statusKey, { key: t.statusKey, label: t.statusLabel, count: 1, category: t.status });
  }
  return [...byKey.values()]
    .sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.label.localeCompare(b.label, "pt-BR"),
    )
    .map(({ key, label, count }) => ({ key, label, count }));
}

/** `selected` vazio = todos os status. */
export const matchesStatus = (t: NormalizedTicket, selected: string[]) =>
  selected.length === 0 || selected.includes(t.statusKey);

export const parseStatusParam = (v: string | null): string[] => (v ? v.split(",").filter(Boolean) : []);

export function slaCardText(c: SlaCard): string {
  switch (c.state) {
    case "achieved": return "Cumprido";
    case "paused": return "Pausado";
    case "none": return "Sem SLA";
    case "breached": return `Estourado há ${formatDuration(c.ms)}`;
    case "risk": return `Estoura em ${formatDuration(c.ms)}`;
    default: return `em ${formatDuration(c.ms)}`;
  }
}
