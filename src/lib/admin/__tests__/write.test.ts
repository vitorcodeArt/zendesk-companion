import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  create: vi.fn(), findFirst: vi.fn(), calls: [] as string[],
  showItem: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn(), reorderItems: vi.fn(), listAll: vi.fn(), bulkOperation: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { adminChange: { create: m.create, findFirst: m.findFirst } } }));
vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  showItem: m.showItem, createItem: m.createItem, updateItem: m.updateItem, deleteItem: m.deleteItem,
  reorderItems: m.reorderItems, listAll: m.listAll, bulkOperation: m.bulkOperation,
}));

import { bulkResource, createResource, deleteResource, previewUndo, reorderResource, undoChange, updateResource } from "../write";
import { planUndo } from "../undo";
import { AdminHttpError } from "../errors";
import { ZendeskApiError } from "@/lib/zendesk/errors";

const ctx = { conn: { id: "c1", subdomain: "acme" } as never, userId: "u1" };
const saved = () => m.create.mock.calls.map((c) => c[0].data);
const last = () => saved().at(-1);

beforeEach(() => {
  Object.values(m).forEach((f) => typeof f === "function" && f.mockReset());
  m.calls = [];
  m.create.mockImplementation(async ({ data }) => ({ id: "ch1", ...data }));
  m.showItem.mockImplementation(async () => { m.calls.push("show"); return { id: 7, title: "Antigo", active: true, url: "u", updated_at: "t" }; });
  m.updateItem.mockImplementation(async (_c, _d, _id, p) => { m.calls.push("update"); return { id: 7, ...p }; });
  m.createItem.mockImplementation(async (_c, _d, p) => { m.calls.push("create"); return { id: 99, ...p }; });
  m.deleteItem.mockImplementation(async () => { m.calls.push("delete"); });
});

describe("gravação do AdminChange", () => {
  it("UPDATE: busca o before imediatamente antes e grava o after da resposta da API", async () => {
    await updateResource(ctx, "triggers", "7", { id: 7, url: "x", title: "Novo", active: true });
    expect(m.calls).toEqual(["show", "update"]); // before ANTES da escrita
    expect(m.updateItem.mock.calls[0][3]).toEqual({ title: "Novo", active: true }); // campos somente leitura removidos
    expect(last()).toMatchObject({
      connectionId: "c1", userId: "u1", resource: "triggers", resourceId: "7", action: "UPDATE", status: "SUCCESS",
      before: { id: 7, title: "Antigo" }, after: { id: 7, title: "Novo" },
    });
  });
  it("CREATE grava o id novo e before nulo; DELETE grava o before", async () => {
    await createResource(ctx, "groups", { name: "Suporte" });
    expect(last()).toMatchObject({ action: "CREATE", resourceId: "99", status: "SUCCESS" });
    expect(last().after).toMatchObject({ id: 99, name: "Suporte" });
    await deleteResource(ctx, "groups", "7");
    expect(last()).toMatchObject({ action: "DELETE", resourceId: "7", before: { title: "Antigo" } });
  });
  it("REORDER guarda a ordem anterior e a nova", async () => {
    m.listAll.mockResolvedValue({ items: [{ id: 1 }, { id: 2 }, { id: 3 }], truncated: false });
    await reorderResource(ctx, "triggers", ["3", "1", "2"]);
    expect(m.reorderItems.mock.calls[0][2]).toEqual(["3", "1", "2"]);
    expect(last()).toMatchObject({ action: "REORDER", before: { ids: [1, 2, 3] }, after: { ids: [3, 1, 2] } });
  });
  it("BULK guarda os itens antes e o job", async () => {
    m.listAll.mockResolvedValue({ items: [{ id: 1, active: true }, { id: 2, active: true }, { id: 3, active: true }], truncated: false });
    m.bulkOperation.mockResolvedValue({ job: { id: "j1", status: "queued" }, response: { job_status: { id: "j1" } } });
    const r = await bulkResource(ctx, "macros", "deactivate", ["1", "2"]);
    expect(r.job?.id).toBe("j1");
    expect(last()).toMatchObject({ action: "BULK", status: "SUCCESS", before: { op: "deactivate", items: [{ id: 1 }, { id: 2 }] } });
  });
  it("falha da Zendesk registra FAILED com o motivo (e mantém o before)", async () => {
    m.updateItem.mockRejectedValue(new ZendeskApiError(422, "x", JSON.stringify({ description: "Title: cannot be blank" })));
    await expect(updateResource(ctx, "triggers", "7", { title: "" })).rejects.toBeInstanceOf(ZendeskApiError);
    expect(last()).toMatchObject({ status: "FAILED", action: "UPDATE", before: { title: "Antigo" }, after: expect.anything() });
    expect(last().error).toContain("cannot be blank");
  });
  it("nunca grava tokens/senhas no histórico", async () => {
    m.showItem.mockResolvedValue({ id: 7, name: "wh", authentication: { type: "basic_auth", data: { username: "u", password: "SEGREDO1" } } });
    m.updateItem.mockResolvedValue({ id: 7, name: "wh2", signing_secret: "SEGREDO2", api_token: "SEGREDO3" });
    await updateResource(ctx, "webhooks", "7", { name: "wh2" });
    const stored = JSON.stringify(saved());
    expect(stored).not.toMatch(/SEGREDO/);
    expect(stored).toContain("[redacted]");
  });
  it("recurso somente leitura ou 'em breve' não aceita escrita", async () => {
    await expect(createResource(ctx, "tags", {})).rejects.toMatchObject({ status: 405 });
    await expect(updateResource(ctx, "audit", "1", {})).rejects.toMatchObject({ status: 405 });
    await expect(createResource(ctx, "dynamic-content", {})).rejects.toMatchObject({ status: 404 });
    expect(m.create).not.toHaveBeenCalled();
  });
});

describe("planUndo", () => {
  const base = { resource: "triggers", resourceId: "7", status: "SUCCESS" as const, after: null };
  it("UPDATE reaplica o before (sem campos somente leitura)", () => {
    expect(planUndo({ ...base, action: "UPDATE", before: { id: 7, url: "u", title: "Antigo" } })).toEqual({ ok: true, kind: "update", id: "7", payload: { title: "Antigo" } });
  });
  it("DELETE recria a partir do before e avisa que o ID será novo", () => {
    const p = planUndo({ ...base, action: "DELETE", before: { id: 7, title: "X" } });
    expect(p).toMatchObject({ ok: true, kind: "recreate", payload: { title: "X" } });
    expect(p.ok && p.kind === "recreate" && p.warning).toMatch(/ID NOVO/);
  });
  it("CREATE → exclui o item criado (se o recurso permitir excluir)", () => {
    expect(planUndo({ ...base, action: "CREATE", before: null })).toEqual({ ok: true, kind: "delete", id: "7" });
    expect(planUndo({ ...base, resource: "users", action: "CREATE", before: null })).toMatchObject({ ok: false });
  });
  it("REORDER restaura a ordem; BULK e FAILED não são desfeitos", () => {
    expect(planUndo({ ...base, action: "REORDER", before: { ids: [1, 2] } })).toEqual({ ok: true, kind: "reorder", ids: [1, 2] });
    expect(planUndo({ ...base, action: "BULK", before: {} })).toMatchObject({ ok: false });
    expect(planUndo({ ...base, action: "UPDATE", before: { a: 1 }, status: "FAILED" })).toMatchObject({ ok: false });
  });
  it("recusa restaurar estado com campos ocultos (segredos redigidos)", () => {
    expect(planUndo({ ...base, resource: "webhooks", action: "UPDATE", before: { name: "x", authentication: { data: { password: "[redacted]" } } } })).toMatchObject({ ok: false, reason: expect.stringContaining("ocultos") });
  });
});

describe("undoChange", () => {
  const row = (o: Record<string, unknown>) => ({ id: "ch0", connectionId: "c1", resource: "triggers", resourceId: "7", status: "SUCCESS", after: null, ...o });

  it("desfaz um UPDATE reaplicando o before e registra a própria reversão", async () => {
    m.findFirst.mockResolvedValue(row({ action: "UPDATE", before: { id: 7, title: "Original", active: true } }));
    await undoChange(ctx, "ch0");
    expect(m.findFirst.mock.calls[0][0].where).toEqual({ id: "ch0", connectionId: "c1" }); // só da própria conexão
    expect(m.updateItem.mock.calls[0][3]).toEqual({ title: "Original", active: true });
    expect(last()).toMatchObject({ action: "UPDATE", resource: "triggers", status: "SUCCESS" });
  });
  it("desfaz DELETE recriando e CREATE excluindo", async () => {
    m.findFirst.mockResolvedValue(row({ action: "DELETE", before: { id: 7, title: "X" } }));
    await undoChange(ctx, "ch0");
    expect(m.createItem.mock.calls[0][2]).toEqual({ title: "X" });
    m.findFirst.mockResolvedValue(row({ action: "CREATE", before: null }));
    await undoChange(ctx, "ch0");
    expect(m.deleteItem.mock.calls[0][2]).toBe("7");
  });
  it("alteração inexistente ou não desfazível → erro", async () => {
    m.findFirst.mockResolvedValue(null);
    await expect(undoChange(ctx, "x")).rejects.toMatchObject({ status: 404 });
    m.findFirst.mockResolvedValue(row({ action: "BULK", before: {} }));
    await expect(undoChange(ctx, "ch0")).rejects.toBeInstanceOf(AdminHttpError);
    expect(m.updateItem).not.toHaveBeenCalled();
  });
  it("prévia traz o estado atual e o alvo para o diff", async () => {
    m.findFirst.mockResolvedValue(row({ action: "UPDATE", before: { id: 7, title: "Original" } }));
    const p = await previewUndo(ctx.conn, "ch0");
    expect(p).toMatchObject({ plan: { ok: true, kind: "update" }, current: { title: "Antigo" }, target: { title: "Original" } });
  });
});
