import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findFirst: vi.fn(), deleteMany: vi.fn(), zendeskFetch: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUserId: vi.fn().mockResolvedValue("u1") }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { findFirst: m.findFirst }, ticketCache: { deleteMany: m.deleteMany } } }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskFetch: m.zendeskFetch }));

import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";
import { postReply } from "../actions";

const ok = { connectionId: "c1", ticketId: "48213", body: "  Olá, Mariana!  " };

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.findFirst.mockResolvedValue({ id: "c1", needsReconnect: false });
  m.zendeskFetch.mockResolvedValue(new Response("{}"));
});

describe("postReply", () => {
  it("publica comentário PÚBLICO via PUT e descarta o cache", async () => {
    expect(await postReply(ok)).toEqual({ ok: true });
    const [, path, init] = m.zendeskFetch.mock.calls[0];
    expect(path).toBe("/api/v2/tickets/48213.json");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ ticket: { comment: { body: "Olá, Mariana!", public: true } } });
    expect(m.deleteMany).toHaveBeenCalledWith({ where: { connectionId: "c1", zendeskTicketId: "48213" } });
  });
  it("só age em conexão do próprio usuário", async () => {
    await postReply(ok);
    expect(m.findFirst).toHaveBeenCalledWith({ where: { id: "c1", userId: "u1" } });
    m.findFirst.mockResolvedValue(null);
    expect(await postReply(ok)).toMatchObject({ ok: false, error: "Conexão não encontrada" });
  });
  it("valida entrada sem chamar a Zendesk", async () => {
    expect(await postReply({ ...ok, body: "   " })).toMatchObject({ ok: false });
    expect(await postReply({ ...ok, ticketId: "1/../2" })).toMatchObject({ ok: false });
    expect(await postReply({ ...ok, body: "x".repeat(10_001) })).toMatchObject({ ok: false });
    expect(m.zendeskFetch).not.toHaveBeenCalled();
  });
  it("recusa conexão que precisa reconectar", async () => {
    m.findFirst.mockResolvedValue({ id: "c1", needsReconnect: true });
    expect(await postReply(ok)).toMatchObject({ ok: false });
    expect(m.zendeskFetch).not.toHaveBeenCalled();
  });
  it("traduz 403 (OAuth só leitura), 422 e 401 e não limpa o cache em falha", async () => {
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskApiError(403, "x"));
    expect(await postReply(ok)).toMatchObject({ ok: false, error: expect.stringMatching(/OAuth têm só leitura/) });
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskApiError(422, "x"));
    expect(await postReply(ok)).toMatchObject({ error: expect.stringMatching(/fechado/) });
    m.zendeskFetch.mockRejectedValueOnce(new ZendeskAuthError("c1"));
    expect(await postReply(ok)).toMatchObject({ error: expect.stringMatching(/Reconecte/) });
    expect(m.deleteMany).not.toHaveBeenCalled();
  });
  it("nota interna formatada, com anexos e HTML limpo", async () => {
    m.findFirst.mockResolvedValue({ id: "c1", subdomain: "acme", needsReconnect: false });
    const html = '<p onclick="x()">Oi <strong>Ana</strong></p><script>alert(1)</script><img src="data:image/png;base64,AA"><img src="https://acme.zendesk.com/attachments/token/a/?name=p.png">';
    expect(await postReply({ ...ok, html, uploads: ["tok1"], isPublic: false })).toEqual({ ok: true });
    expect(JSON.parse(m.zendeskFetch.mock.calls[0][2].body).ticket.comment).toEqual({
      html_body: '<p>Oi <strong>Ana</strong></p><img src="https://acme.zendesk.com/attachments/token/a/?name=p.png" alt="">',
      public: false,
      uploads: ["tok1"],
    });
  });
  it("HTML sem conteúdo ou grande demais não é enviado", async () => {
    m.findFirst.mockResolvedValue({ id: "c1", subdomain: "acme", needsReconnect: false });
    expect(await postReply({ ...ok, html: "<p></p>" })).toMatchObject({ ok: false, error: "A resposta está vazia" });
    expect(await postReply({ ...ok, html: `<p>${"é".repeat(31_000)}</p>` })).toMatchObject({ ok: false });
    expect(await postReply({ ...ok, html: "<p>a</p>", uploads: ["../x"] })).toMatchObject({ ok: false });
    expect(m.zendeskFetch).not.toHaveBeenCalled();
  });
});
