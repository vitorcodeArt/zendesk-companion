import { describe, expect, it } from "vitest";
import { matchesStatus, parseStatusParam, statusOptions, elapsedDays, noteDate, customerWaiting, pickSlaMetrics, relativeTime, slaCardState, adherenceTone, counts, formatDuration, matchesFilter, matchesSearch, score, slaInfo, slaLabel, sortTickets } from "../derive";
import { normalizeTickets, pickSla, type RawTicket, type StatusMap } from "../normalize";
import type { NormalizedTicket } from "../types";

const NOW = new Date("2026-12-04T12:00:00Z").getTime();
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const H = 3600_000;
const D = 24 * H;

const mk = (o: Partial<NormalizedTicket> = {}): NormalizedTicket => ({
  key: "c:1", id: 1, subject: "Erro no login", status: "open", statusKey: "open", statusLabel: "Aberto", priority: "normal",
  requesterName: "Ana Souza", requesterEmail: null, organizationId: null, brandId: null, channel: null, organizationName: null, description: "", tags: [],
  createdAt: iso(-10 * D), updatedAt: iso(-1 * H), slaBreachAt: null, slaPaused: false, url: "", ...o,
});

describe("SLA", () => {
  it("estourado, em risco, ok, pausado, sem SLA", () => {
    expect(slaInfo(mk({ slaBreachAt: iso(-40 * 60_000) }), NOW)).toEqual({ state: "breached", ms: 40 * 60_000 });
    expect(slaInfo(mk({ slaBreachAt: iso(H + 12 * 60_000) }), NOW).state).toBe("risk");
    expect(slaInfo(mk({ slaBreachAt: iso(3 * H) }), NOW).state).toBe("ok");
    expect(slaInfo(mk({ slaPaused: true }), NOW).state).toBe("paused");
    expect(slaInfo(mk(), NOW).state).toBe("none");
  });
  it("rótulos", () => {
    expect(slaLabel(slaInfo(mk({ slaBreachAt: iso(-40 * 60_000) }), NOW))).toBe("Estourado há 40 min");
    expect(slaLabel(slaInfo(mk({ slaBreachAt: iso(H + 12 * 60_000) }), NOW))).toBe("Estoura em 1h 12min");
    expect(slaLabel({ state: "paused" })).toBe("Pausado (pendente)");
    expect(slaLabel({ state: "none" })).toBe("Sem SLA");
    expect(formatDuration(2 * D + 3 * H)).toBe("2d 3h");
  });
  it("pickSla: menor breach ativo; ignora cumpridos; pausado", () => {
    const base = { id: 1, status: "open", created_at: "", updated_at: "" } as RawTicket;
    expect(pickSla({ ...base, slas: { policy_metrics: [
      { stage: "active", breach_at: "2026-12-05T00:00:00Z" },
      { stage: "active", breach_at: "2026-12-04T15:00:00Z" },
      { stage: "achieved", breach_at: "2026-12-01T00:00:00Z" },
    ] } }).slaBreachAt).toBe("2026-12-04T15:00:00Z");
    expect(pickSla({ ...base, slas: { policy_metrics: [{ stage: "paused", breach_at: "2026-12-05T00:00:00Z" }] } }))
      .toEqual({ slaBreachAt: null, slaPaused: true });
    expect(pickSla(base)).toEqual({ slaBreachAt: null, slaPaused: false });
  });
});

describe("aderência, filtros, score, ordenação, busca", () => {
  it("tons", () => {
    expect([adherenceTone(0), adherenceTone(1), adherenceTone(2), adherenceTone(3), adherenceTone(4)])
      .toEqual(["success", "success", "warning", "warning", "danger"]);
  });
  it("filtros e contagens", () => {
    const list = [
      mk({ id: 1, slaBreachAt: iso(-H) }),
      mk({ id: 2, slaBreachAt: iso(H) }),
      mk({ id: 3, status: "pending", updatedAt: iso(-5 * D) }),
    ];
    expect(counts(list, NOW)).toEqual({ open: 3, breached: 1, risk: 1, stale: 1, waiting: 2 });
    expect(matchesFilter(list[2], "waiting", NOW)).toBe(false);
  });
  it("score ordena estourado + urgente primeiro e respeita o limite 100", () => {
    const worst = mk({ id: 9, priority: "urgent", slaBreachAt: iso(-H), updatedAt: iso(-9 * D) });
    expect(score(worst, NOW)).toBe(100);
    const sorted = sortTickets([mk({ id: 1, priority: "low" }), worst], "score", NOW);
    expect(sorted[0].id).toBe(9);
  });
  it("ordena por SLA mais próximo e por dias sem atualizar", () => {
    const a = mk({ id: 1, slaBreachAt: iso(5 * H) });
    const b = mk({ id: 2, slaBreachAt: iso(H) });
    const c = mk({ id: 3, updatedAt: iso(-8 * D) });
    expect(sortTickets([a, c, b], "sla", NOW).map((t) => t.id)).toEqual([2, 1, 3]);
    expect(sortTickets([a, c, b], "stale", NOW)[0].id).toBe(3);
  });
  it("busca por assunto, solicitante e #id", () => {
    const t = mk({ id: 4821 });
    expect(matchesSearch(t, "login")).toBe(true);
    expect(matchesSearch(t, "ana")).toBe(true);
    expect(matchesSearch(t, "#4821")).toBe(true);
    expect(matchesSearch(t, "zzz")).toBe(false);
  });
});

describe("normalizeTickets", () => {
  it("descarta solved/closed e resolve solicitante/organização", () => {
    const raw = [
      { id: 1, subject: "A", status: "open", priority: "high", requester_id: 7, organization_id: 3, created_at: "", updated_at: "" },
      { id: 2, subject: "B", status: "solved", created_at: "", updated_at: "" },
    ] as RawTicket[];
    const out = normalizeTickets(raw, [{ id: 7, name: "Ana" }], [{ id: 3, name: "Acme" }], { connectionId: "c1", subdomain: "x" });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ key: "c1:1", requesterName: "Ana", organizationName: "Acme", priority: "high" });
  });
});

describe("seção SLA do detalhe", () => {
  it("estado por métrica", () => {
    expect(slaCardState(undefined, NOW)).toEqual({ state: "none" });
    expect(slaCardState({ metric: "x", stage: "achieved", breachAt: iso(-H) }, NOW)).toEqual({ state: "achieved" });
    expect(slaCardState({ metric: "x", stage: "paused", breachAt: iso(H) }, NOW)).toEqual({ state: "paused" });
    expect(slaCardState({ metric: "x", stage: "active", breachAt: iso(-H) }, NOW)).toEqual({ state: "breached", ms: H });
    expect(slaCardState({ metric: "x", stage: "active", breachAt: iso(H) }, NOW).state).toBe("risk");
    expect(slaCardState({ metric: "x", stage: "active", breachAt: iso(5 * H) }, NOW).state).toBe("active");
  });
  it("mapeia as três métricas", () => {
    const m = pickSlaMetrics([
      { metric: "first_reply_time", stage: "achieved", breachAt: null },
      { metric: "agent_work_time", stage: "active", breachAt: null },
      { metric: "next_reply_time", stage: "active", breachAt: null },
    ]);
    expect([m.first?.metric, m.next?.metric, m.resolution?.metric]).toEqual(["first_reply_time", "next_reply_time", "agent_work_time"]);
  });
  it("cliente aguardando e tempo relativo", () => {
    expect(customerWaiting("2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z")).toBe(true);
    expect(customerWaiting("2026-12-03T00:00:00Z", "2026-12-02T00:00:00Z")).toBe(false);
    expect(customerWaiting(null, "2026-12-02T00:00:00Z")).toBe(true);
    expect(customerWaiting(null, null)).toBe(false);
    expect(relativeTime(iso(-3 * H), NOW)).toBe("há 3 h");
    expect(relativeTime(iso(-2 * D), NOW)).toBe("há 2 dias");
  });
});

describe("regras de aderência", () => {
  it("limites configuráveis", () => {
    const rules = { warnDays: 1, criticalDays: 3, businessDays: false };
    expect([adherenceTone(0, rules), adherenceTone(1, rules), adherenceTone(3, rules)]).toEqual(["success", "warning", "danger"]);
    const t = mk({ updatedAt: iso(-3 * D) });
    expect(matchesFilter(t, "stale", NOW, rules)).toBe(true);
    expect(matchesFilter(t, "stale", NOW)).toBe(false); // padrão: 4 dias
  });
  it("dias úteis ignoram fim de semana", () => {
    const fri = new Date("2026-12-04T12:00:00").getTime(); // sexta
    const mon = new Date("2026-12-07T12:00:00").getTime();
    const tue = new Date("2026-12-08T12:00:00").getTime();
    expect(elapsedDays(fri, mon, false)).toBe(3);
    expect(elapsedDays(fri, mon, true)).toBe(1);
    expect(elapsedDays(fri, tue, true)).toBe(2);
  });
  it("data da nota", () => {
    const now = new Date("2026-12-04T15:00:00").getTime();
    expect(noteDate("2026-12-04T10:12:00", now)).toMatch(/^Hoje, /);
    expect(noteDate("2026-12-03T10:12:00", now)).toMatch(/^Ontem, /);
    expect(noteDate("2026-11-20T10:12:00", now)).toMatch(/^20\/11, /);
  });
});

describe("status (padrão e personalizados)", () => {
  const raw = [
    { id: 1, subject: "A", status: "open", created_at: "", updated_at: "" },
    { id: 2, subject: "B", status: "pending", custom_status_id: 77, created_at: "", updated_at: "" },
    { id: 3, subject: "C", status: "pending", custom_status_id: 77, created_at: "", updated_at: "" },
    { id: 4, subject: "D", status: "pending", created_at: "", updated_at: "" },
    { id: 5, subject: "E", status: "solved", created_at: "", updated_at: "" },
  ] as RawTicket[];
  const custom: StatusMap = new Map([[77, { label: "Aguardando cliente", category: "pending" }]]);
  const ctx = { connectionId: "c", subdomain: "x" };

  it("usa o rótulo do status personalizado e cai no padrão sem ele", () => {
    const out = normalizeTickets(raw, [], [], ctx, custom);
    expect(out.map((t) => [t.statusKey, t.statusLabel])).toEqual([
      ["open", "Aberto"], ["cs:77", "Aguardando cliente"], ["cs:77", "Aguardando cliente"], ["pending", "Pendente"],
    ]);
    // conta sem o recurso: tudo vira status padrão
    expect(normalizeTickets(raw, [], [], ctx)[1]).toMatchObject({ statusKey: "pending", statusLabel: "Pendente" });
  });
  it("opções com contagem, ordenadas por categoria", () => {
    const opts = statusOptions(normalizeTickets(raw, [], [], ctx, custom));
    expect(opts).toEqual([
      { key: "open", label: "Aberto", count: 1 },
      { key: "cs:77", label: "Aguardando cliente", count: 2 }, // categoria pending, ordem alfabética
      { key: "pending", label: "Pendente", count: 1 },
    ]);
  });
  it("filtro por status (vazio = todos; múltiplos = união)", () => {
    const t = normalizeTickets(raw, [], [], ctx, custom);
    expect(t.filter((x) => matchesStatus(x, [])).length).toBe(4);
    expect(t.filter((x) => matchesStatus(x, ["cs:77"])).map((x) => x.id)).toEqual([2, 3]);
    expect(t.filter((x) => matchesStatus(x, ["open", "pending"])).map((x) => x.id)).toEqual([1, 4]);
    expect(parseStatusParam("open,cs:77")).toEqual(["open", "cs:77"]);
    expect(parseStatusParam(null)).toEqual([]);
  });
});
