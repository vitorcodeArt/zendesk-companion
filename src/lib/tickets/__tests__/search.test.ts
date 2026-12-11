import { beforeEach, describe, expect, it, vi } from "vitest";

const z = vi.hoisted(() => ({ json: vi.fn() }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: z.json, zendeskFetch: vi.fn() }));

import { fetchTicketFacts, onlyAiQuery, searchPath, searchTicketPage, ticketTiming } from "../search";

const conn = {} as never;
const input = { query: "x", sortBy: "created_at", sortOrder: "desc", limit: 50, offset: 0 } as const;
/** Zendesk de mentira com `count` resultados. */
const fake = (count: number) =>
  z.json.mockImplementation(async (_c: unknown, path: string) => {
    const page = Number(new URL(path, "https://x").searchParams.get("page"));
    const start = (page - 1) * 100;
    return { count, results: Array.from({ length: Math.max(0, Math.min(100, count - start)) }, (_, i) => ({ id: start + i + 1 })) };
  });

beforeEach(() => z.json.mockReset());

describe("searchPath", () => {
  const query = (path: string) => new URL(path, "https://x").searchParams;

  it("mantém aspas e operadores, impõe type:ticket e a ordenação", () => {
    const q = query(searchPath('"pedido atrasado" status:open tags:vip created>2026-01-01', "updated_at", "asc", 2));
    expect(q.get("query")).toBe('type:ticket "pedido atrasado" status:open tags:vip created>2026-01-01');
    expect([q.get("sort_by"), q.get("sort_order"), q.get("page")]).toEqual(["updated_at", "asc", "2"]);
  });

  it("não deixa trocar o tipo buscado, mas preserva ticket_type:", () => {
    expect(query(searchPath("type:user ticket_type:incident", "created_at", "desc", 1)).get("query")).toBe("type:ticket ticket_type:incident");
  });
});

describe("searchTicketPage", () => {
  it("pagina por cursor atravessando páginas da Zendesk", async () => {
    fake(300);
    const r = await searchTicketPage(conn, { ...input, limit: 150, offset: 50 });
    expect(r.tickets.map((t) => t.id)).toEqual(Array.from({ length: 150 }, (_, i) => i + 51));
    expect(r).toMatchObject({ total: 300, truncated: false, nextOffset: 200 });
  });

  it("encerra o cursor no último resultado", async () => {
    fake(30);
    expect(await searchTicketPage(conn, input)).toMatchObject({ total: 30, truncated: false, nextOffset: null });
    expect(z.json).toHaveBeenCalledTimes(1);
  });

  it("para em 1.000 e avisa que truncou, sem pedir a 11ª página", async () => {
    fake(5000);
    const r = await searchTicketPage(conn, { ...input, limit: 200, offset: 900 });
    expect(r.tickets).toHaveLength(100);
    expect(r).toMatchObject({ total: 5000, truncated: true, nextOffset: null });
    expect(z.json).toHaveBeenCalledTimes(1);
  });
});

describe("fetchTicketFacts", () => {
  it("busca em lotes de 100, entende os dois formatos de métricas e lê o support_type", async () => {
    z.json
      .mockResolvedValueOnce({ tickets: [{ id: 1, support_type: "ai_agent", metric_set: { solved_at: "2026-01-02T00:00:00Z" } }] })
      .mockResolvedValueOnce({ tickets: [], metric_sets: [{ ticket_id: 101, solved_at: "2026-01-03T00:00:00Z" }, { ticket_id: 102, solved_at: null }] });
    const r = await fetchTicketFacts(conn, Array.from({ length: 150 }, (_, i) => i + 1));
    expect([...r.solvedAt.keys()]).toEqual([1, 101]);
    expect([...r.supportType]).toEqual([[1, "ai_agent"]]);
    expect(z.json).toHaveBeenCalledTimes(2);
    expect(z.json.mock.calls[0][1]).toContain("include=metric_sets");
  });
});

describe("onlyAiQuery", () => {
  it("só quando a busca pede apenas IA", () => {
    expect(onlyAiQuery("atraso support_type:ai_agent")).toBe(true);
    expect(onlyAiQuery("support_type:ai_agent support_type:agent")).toBe(false);
    expect(onlyAiQuery("-support_type:ai_agent")).toBe(false);
  });
});

describe("ticketTiming", () => {
  const created = "2026-01-01T00:00:00Z";
  const now = Date.parse("2026-01-11T00:00:00Z");

  it("com solved_at conta até a solução, com uma casa decimal", () => {
    expect(ticketTiming("solved", created, "2026-01-02T06:00:00Z", now)).toEqual({ isSolved: true, solvedAt: "2026-01-02T06:00:00Z", durationDays: 1.3 });
  });

  it("sem solved_at conta até agora", () => {
    expect(ticketTiming("open", created, undefined, now)).toEqual({ isSolved: false, solvedAt: null, durationDays: 10 });
  });

  it("ignora a solução antiga de um ticket reaberto e não inventa duração sem a data", () => {
    expect(ticketTiming("open", created, "2026-01-02T00:00:00Z", now).solvedAt).toBeNull();
    expect(ticketTiming("closed", created, undefined, now).durationDays).toBeNull();
  });
});
