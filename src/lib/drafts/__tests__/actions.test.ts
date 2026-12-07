import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findFirst: vi.fn(), updateMany: vi.fn(), postReply: vi.fn(), userId: "u1" }));
vi.mock("@/lib/auth", () => ({ requireUserId: vi.fn(async () => m.userId) }));
vi.mock("@/lib/db", () => ({ prisma: { ticketDraft: { findFirst: m.findFirst, updateMany: m.updateMany } } }));
vi.mock("@/lib/tickets/actions", () => ({ postReply: m.postReply }));

import { discardDraft, sendDraft } from "../actions";

beforeEach(() => {
  Object.values(m).forEach((f) => typeof f === "function" && f.mockReset());
  m.userId = "u1";
  m.findFirst.mockResolvedValue({ id: "d1", connectionId: "c1", ticketId: "48213" });
  m.postReply.mockResolvedValue({ ok: true });
  m.updateMany.mockResolvedValue({ count: 1 });
});

describe("sendDraft", () => {
  it("envia o texto EDITADO como resposta pública e marca SENT", async () => {
    expect(await sendDraft({ draftId: "d1", body: "  Texto revisado  " })).toEqual({ ok: true });
    expect(m.postReply).toHaveBeenCalledWith({ connectionId: "c1", ticketId: "48213", body: "Texto revisado", html: undefined, uploads: undefined, isPublic: undefined });
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: "d1", status: "PENDING" },
      data: { status: "SENT", sentAt: expect.any(Date), body: "Texto revisado" },
    });
  });
  it("só busca rascunhos PENDING de conexões do próprio usuário", async () => {
    await sendDraft({ draftId: "d1", body: "x" });
    expect(m.findFirst.mock.calls[0][0].where).toEqual({ id: "d1", status: "PENDING", connection: { userId: "u1" } });
    m.findFirst.mockResolvedValue(null);
    expect(await sendDraft({ draftId: "d1", body: "x" })).toMatchObject({ ok: false });
    expect(m.postReply).toHaveBeenCalledTimes(1); // o segundo não chegou à Zendesk
  });
  it("falha no envio mantém o rascunho PENDING", async () => {
    m.postReply.mockResolvedValue({ ok: false, error: "Sem permissão" });
    expect(await sendDraft({ draftId: "d1", body: "x" })).toEqual({ ok: false, error: "Sem permissão" });
    expect(m.updateMany).not.toHaveBeenCalled();
  });
  it("valida entrada sem tocar no banco", async () => {
    expect(await sendDraft({ draftId: "d1", body: "   " })).toMatchObject({ ok: false });
    expect(await sendDraft({ draftId: "d1", body: "x".repeat(10_001) })).toMatchObject({ ok: false });
    expect(m.findFirst).not.toHaveBeenCalled();
  });
});

describe("discardDraft", () => {
  it("descarta só rascunho PENDING do próprio usuário", async () => {
    expect(await discardDraft("d1")).toEqual({ ok: true });
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: "d1", status: "PENDING", connection: { userId: "u1" } },
      data: { status: "DISCARDED" },
    });
    m.updateMany.mockResolvedValue({ count: 0 });
    expect(await discardDraft("d-de-outro")).toMatchObject({ ok: false });
  });
});
