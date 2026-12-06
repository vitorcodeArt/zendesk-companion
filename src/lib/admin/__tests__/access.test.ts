import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn(), count: vi.fn(), zendeskJson: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: { zendeskConnection: { findFirst: m.findFirst, update: m.update }, adminChange: { count: m.count } },
}));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: m.zendeskJson, zendeskFetch: vi.fn() }));

import { __resetRoleCache, assertAdminAccess, assertWriteRate, requireAdminConnection } from "../access";
import { AdminHttpError, toAdminError } from "../errors";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

const conn = (o: Record<string, unknown> = {}) => ({
  id: "c1", userId: "u1", subdomain: "acme", isAdminConnection: true, adminReadOnly: false, needsReconnect: false,
  zendeskRole: "admin", confirmedAt: new Date(), ...o,
});
const status = async (p: Promise<unknown>) => p.then(() => 200, (e: AdminHttpError) => e.status);

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  __resetRoleCache();
  m.findFirst.mockResolvedValue(conn());
  m.zendeskJson.mockResolvedValue({ user: { role: "admin" } });
  m.count.mockResolvedValue(0);
});

describe("assertAdminAccess (regras puras)", () => {
  it("exige conexão de administração, sem reconexão pendente, e papel admin", () => {
    expect(() => assertAdminAccess(conn(), "admin", false)).not.toThrow();
    expect(() => assertAdminAccess(conn({ isAdminConnection: false }), "admin", false)).toThrow(/não é de administração/);
    expect(() => assertAdminAccess(conn({ needsReconnect: true }), "admin", false)).toThrow(/reconectada/);
    for (const role of ["agent", "end-user", null]) expect(() => assertAdminAccess(conn(), role, false)).toThrow(/papel admin/);
  });
  it("modo somente leitura bloqueia escrita mas não leitura", () => {
    expect(() => assertAdminAccess(conn({ adminReadOnly: true }), "admin", false)).not.toThrow();
    expect(() => assertAdminAccess(conn({ adminReadOnly: true }), "admin", true)).toThrow(/somente leitura/);
  });
});

describe("requireAdminConnection", () => {
  it("só encontra conexões do próprio usuário", async () => {
    await requireAdminConnection("u1", "c1");
    expect(m.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c1", userId: "u1" });
    m.findFirst.mockResolvedValue(null);
    expect(await status(requireAdminConnection("u1", "c-de-outro"))).toBe(404);
  });
  it("agente → 403 com mensagem clara (papel revalidado, não o do banco)", async () => {
    m.zendeskJson.mockResolvedValue({ user: { role: "agent" } });
    await expect(requireAdminConnection("u1", "c1")).rejects.toMatchObject({ status: 403, message: expect.stringContaining("“agent”") });
    expect(m.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { zendeskRole: "agent" } }); // persiste a mudança
  });
  it("promovido a admin passa, mesmo com papel antigo no banco", async () => {
    m.findFirst.mockResolvedValue(conn({ zendeskRole: "agent" }));
    expect(await status(requireAdminConnection("u1", "c1"))).toBe(200);
  });
  it("conexão que não é de administração nem chega a consultar a Zendesk", async () => {
    m.findFirst.mockResolvedValue(conn({ isAdminConnection: false }));
    expect(await status(requireAdminConnection("u1", "c1"))).toBe(403);
    expect(m.zendeskJson).not.toHaveBeenCalled();
  });
  it("revalida o papel via /users/me e cacheia por 10 minutos", async () => {
    vi.useFakeTimers();
    await requireAdminConnection("u1", "c1");
    await requireAdminConnection("u1", "c1");
    expect(m.zendeskJson).toHaveBeenCalledTimes(1);
    expect(m.zendeskJson.mock.calls[0][1]).toBe("/api/v2/users/me.json");
    vi.advanceTimersByTime(10 * 60_000 + 1000);
    await requireAdminConnection("u1", "c1");
    expect(m.zendeskJson).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it("escrita em modo somente leitura → 403; leitura continua permitida", async () => {
    m.findFirst.mockResolvedValue(conn({ adminReadOnly: true }));
    expect(await status(requireAdminConnection("u1", "c1", { write: true }))).toBe(403);
    expect(await status(requireAdminConnection("u1", "c1"))).toBe(200);
  });
  it("rate limit: 30 escritas por minuto por usuário → 429", async () => {
    m.count.mockResolvedValue(30);
    expect(await status(requireAdminConnection("u1", "c1", { write: true }))).toBe(429);
    expect(await status(requireAdminConnection("u1", "c1"))).toBe(200); // leituras não contam
    m.count.mockResolvedValue(29);
    expect(await status(assertWriteRate("u1"))).toBe(200);
    expect(m.count.mock.calls.at(-1)?.[0].where.userId).toBe("u1");
  });
});

describe("toAdminError", () => {
  it("traduz erros da Zendesk sem vazar detalhes internos", () => {
    expect(toAdminError(new ZendeskAuthError("c1"))).toMatchObject({ status: 409, code: "needs_reconnect" });
    expect(toAdminError(new ZendeskApiError(403, "x"))).toMatchObject({ status: 403 });
    const e = toAdminError(new ZendeskApiError(422, "x", JSON.stringify({ error: "RecordInvalid", description: "Record validation errors", details: { title: [{ description: "Title: cannot be blank" }] } })));
    expect(e.status).toBe(422);
    expect(e.message).toContain("cannot be blank");
    expect(toAdminError(new Error("segredo interno abc"))).toEqual({ status: 500, message: "Erro interno. Tente novamente.", code: "internal" });
  });
});
