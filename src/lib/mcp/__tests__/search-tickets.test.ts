import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ json: vi.fn(), conns: vi.fn() }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: m.json, zendeskFetch: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { findMany: m.conns }, userSettings: { findUnique: async () => null } } }));

import { searchTicketsTool } from "../search-tickets";

const ctx = { userId: "u1", scopes: ["tickets:read"] };
const input = { query: "atraso", sortBy: "created_at", sortOrder: "desc", limit: 50, classify: true } as const;
const conn = (id: string, subdomain: string) => ({ id, subdomain, userId: "u1", needsReconnect: false, createdAt: new Date() });

beforeEach(() => {
  m.conns.mockReset().mockResolvedValue([conn("c1", "acme")]);
  m.json.mockReset().mockImplementation(async (_c: unknown, path: string) => {
    if (path.startsWith("/api/v2/search")) {
      return { count: 1, results: [{ id: 10, subject: "Atraso", status: "solved", via: { channel: "email" }, brand_id: 1, group_id: 2, assignee_id: 2, requester_id: 1, tags: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" }] };
    }
    if (path.includes("show_many.json?ids=10&include=metric_sets")) return { tickets: [{ id: 10 }], metric_sets: [{ ticket_id: 10, solved_at: "2026-01-02T00:00:00Z" }] };
    if (path.startsWith("/api/v2/users/show_many")) return { users: [{ id: 2, name: "Ana" }] };
    return { comments: [{ author_id: 2, public: true, created_at: "2026-01-01T01:00:00Z", body: "TEXTO SECRETO" }], users: [{ id: 2, name: "Ana", role: "agent" }] };
  });
});

describe("search_tickets", () => {
  it("devolve datas e quem atendeu, sem o corpo dos comentários", async () => {
    const r = await searchTicketsTool(ctx, input);
    expect(r.data).toMatchObject({
      connection: "acme", total: 1, truncated: false, nextCursor: null,
      items: [{ id: 10, channel: "email", assigneeName: "Ana", solvedAt: "2026-01-02T00:00:00Z", durationDays: 1, isSolved: true, supportType: "humano", firstHumanReplyAt: "2026-01-01T01:00:00Z" }],
    });
    expect(JSON.stringify(r)).not.toContain("TEXTO SECRETO");
  });

  it("usa o support_type da Zendesk, mesmo sem ler os comentários", async () => {
    const r = await searchTicketsTool(ctx, { ...input, query: "support_type:ai_agent", classify: false });
    expect(r.data).toMatchObject({ items: [{ supportType: "ia", zendeskSupportType: "ai_agent" }] });
  });

  it("sem classify não lê comentários", async () => {
    const r = await searchTicketsTool(ctx, { ...input, classify: false });
    expect((r.data.items as { supportType: unknown }[])[0].supportType).toBeNull();
    expect(m.json.mock.calls.some((c) => String(c[1]).includes("/comments"))).toBe(false);
  });

  it("só busca nas conexões do dono do token", async () => {
    await expect(searchTicketsTool(ctx, { ...input, connection: "globex" })).rejects.toThrow(/não encontrada/);
    expect(m.conns.mock.calls[0][0].where).toMatchObject({ userId: "u1" });
  });

  it("exige connection quando há mais de uma e o escopo tickets:read", async () => {
    m.conns.mockResolvedValue([conn("c1", "acme"), conn("c2", "globex")]);
    await expect(searchTicketsTool(ctx, input)).rejects.toThrow(/connection/);
    await expect(searchTicketsTool({ userId: "u1", scopes: [] }, input)).rejects.toThrow(/tickets:read/);
  });
});
