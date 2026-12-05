import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findFirst: vi.fn(), deleteMany: vi.fn(), zendeskFetch: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUserId: vi.fn().mockResolvedValue("u1") }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { findFirst: m.findFirst }, ticketCache: { deleteMany: m.deleteMany } } }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskFetch: m.zendeskFetch }));

import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { postPublicReply } from "../actions";

const ok = { connectionId: "c1", ticketId: "48213", body: "  Olá, Mariana!  " };

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.findFirst.mockResolvedValue({ id: "c1", needsReconnect: false });
  m.zendeskFetch.mockResolvedValue(new Response("{}"));
});

describe("postPublicReply", () => {
  it("publica comentário PÚBLICO via PUT e descarta o cache", async () => {
    expect(await postPublicReply(ok)).toEqual({ ok: true });
    const [, path, init] = m.zendeskFetch.mock.calls[0];
    expect(path).toBe("/api/v2/tickets/48213.json");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ ticket: { comment: { body: "Olá, Mariana!", public: true } } });
    expect(m.deleteMany).toHaveBeenCalledWith({ where: { connectionId: "c1", zendeskTicketId: "48213" } });
  });
  it("só age em conexão do próprio usuário", async () => {
    await postPublicReply(ok);
    expect(m.findFirst).toHaveBeenCalledWith({ where: { id: "c1", userId: "u1" } });
    m.findFirst.mockResolvedValue(null);
    expect(await postPublicReply(ok)).toMatchObject({ ok: false, error: "Conexão não encontrada" });
  });
  it("valida entrada sem chamar a Zendesk", async () => {
    expect(await postPublicReply({ ...ok, body: "   " })).toMatchObject({ ok: false });
    expect(await postPublicReply({ ...ok, ticketId: "1/../2" })).toMatchObject({ ok: false });
    expect(await postPublicReply({ ...ok, body: "x".repeat(10_001) })).toMatchObject({ ok: false });
    expect(m.zendeskFetch).not.toHaveBeenCalled();
  });
  it("recusa conexão que precisa reconectar", async () => {
    m.findFirst.mockResolvedValue({ id: "c1", needsReconnect: true });
    expect(await postPublicReply(ok)).toMatchObject({ ok: false });
    expect(m.zendeskFetch).not.toHaveBeenCalled();
  });
  it("traduz 403 (OAuth só leitura), 422 e 401 e não limpa o cache em falha", async () => {
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskApiError(403, "x"));
    expect(await postPublicReply(ok)).toMatchObject({ ok: false, error: expect.stringMatching(/OAuth têm só leitura/) });
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskApiError(422, "x"));
    expect(await postPublicReply(ok)).toMatchObject({ error: expect.stringMatching(/fechado/) });
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskAuthError("c1"));
    expect(await postPublicReply(ok)).toMatchObject({ error: expect.stringMatching(/Reconecte/) });
    expect(m.deleteMany).not.toHaveBeenCalled();
  });
});
