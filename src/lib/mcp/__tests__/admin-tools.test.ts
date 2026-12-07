import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const m = vi.hoisted(() => ({
  zendeskJson: vi.fn(), zendeskFetch: vi.fn(), require: vi.fn(), connections: vi.fn(),
  count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn(), record: vi.fn(),
}));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: m.zendeskJson, zendeskFetch: m.zendeskFetch }));
vi.mock("@/lib/admin/access", () => ({ requireAdminConnection: m.require }));
vi.mock("@/lib/db", () => ({
  prisma: {
    zendeskConnection: { findMany: m.connections },
    adminProposal: { count: m.count, create: m.create, findFirst: m.findFirst, updateMany: m.updateMany, update: m.update },
    adminChange: { create: m.record },
  },
}));

import { applyProposal } from "@/lib/admin/proposals";
import { adminGet, adminListInstances, adminProposeChange } from "../admin-tools";
import { ADMIN_SCOPES, grantedScopes, parseScopes } from "../config";

const conn = { id: "c1", subdomain: "acme", isAdminConnection: true, adminReadOnly: false, needsReconnect: false };
const ctx = { userId: "u1", scopes: ["admin:read", "admin:propose"] };
const trigger = { id: 1, title: "T", active: true, conditions: { all: [{ field: "status", operator: "is", value: "new" }], any: [] }, actions: [{ field: "priority", value: "high" }], updated_at: "x" };
const writes = () => [...m.zendeskJson.mock.calls, ...m.zendeskFetch.mock.calls].filter((c) => c[2]?.method && c[2].method !== "GET");

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.connections.mockResolvedValue([conn]);
  m.require.mockResolvedValue(conn);
  m.count.mockResolvedValue(0);
  m.create.mockImplementation(async ({ data }) => ({ id: "p1", status: "PENDING", ...data }));
  m.zendeskJson.mockImplementation(async (_c, path: string) => (path.includes("/triggers/1") ? { trigger } : {}));
});

describe("escopos de administração", () => {
  it("nunca são concedidos por padrão nem só por serem pedidos", () => {
    for (const s of ADMIN_SCOPES) expect(parseScopes("")).not.toContain(s);
    expect(grantedScopes(parseScopes("tickets:read admin:read admin:propose")!, [])).toEqual(["tickets:read"]);
    expect(grantedScopes(["tickets:read"], ["admin:propose"])).toEqual(["tickets:read", "admin:read", "admin:propose"]);
    expect(grantedScopes(["tickets:read"], ["admin:read", "outro"])).toEqual(["tickets:read", "admin:read"]);
  });
  it("as tools exigem o escopo", async () => {
    await expect(adminListInstances({ userId: "u1", scopes: ["tickets:read"] })).rejects.toThrow(/admin:read/);
    await expect(adminProposeChange({ userId: "u1", scopes: ["admin:read"] }, { connection: "acme", resource: "triggers", action: "delete", id: "1", reason: "limpeza" })).rejects.toThrow(/admin:propose/);
  });
});

describe("tools admin nunca escrevem na Zendesk", () => {
  it("o módulo não importa a camada de escrita", () => {
    const source = readFileSync("src/lib/mcp/admin-tools.ts", "utf8");
    expect(source).not.toMatch(/admin\/(write|bulk|webhooks)"/);
    expect(source).not.toMatch(/createItem|updateItem|deleteItem|applyProposal/);
  });
  it("admin_get traz a regra em português", async () => {
    const out = await adminGet(ctx, { connection: "acme", resource: "triggers", id: "1" });
    expect(out.data.description).toContain("Quando");
    expect(m.require).toHaveBeenCalledWith("u1", "c1");
    expect(writes()).toEqual([]);
  });
  it("admin_propose_change guarda antes e depois, sem tocar na Zendesk", async () => {
    await adminProposeChange(ctx, { connection: "acme", resource: "triggers", action: "update", id: "1", payload: { title: "Novo" }, reason: "padronizar" });
    const data = m.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ action: "UPDATE", resourceId: "1", before: { title: "T" }, after: { title: "Novo" }, payload: { title: "Novo" } });
    expect(writes()).toEqual([]);
  });
  it("recusa segredos, recurso somente leitura e conexão alheia", async () => {
    const base = { connection: "acme", action: "update" as const, id: "1", reason: "motivo" };
    await expect(adminProposeChange(ctx, { ...base, resource: "webhooks", payload: { authentication: { type: "bearer_token", data: { token: "x" } } } })).rejects.toThrow(/segredos/);
    await expect(adminProposeChange(ctx, { ...base, resource: "audit", payload: { a: 1 } })).rejects.toThrow(/não permite/);
    await expect(adminGet(ctx, { connection: "globex", resource: "triggers", id: "1" })).rejects.toThrow(/não encontrada/);
    expect(m.create).not.toHaveBeenCalled();
  });
});

describe("aplicar proposta (pelo app)", () => {
  const proposal = { id: "p1", status: "PENDING", resource: "triggers", resourceId: "1", action: "UPDATE", before: { ...trigger, updated_at: "antigo" }, payload: { title: "Novo" } };
  const write = { conn: conn as never, userId: "u1" };

  it("escreve e registra no histórico", async () => {
    m.findFirst.mockResolvedValue(proposal);
    m.updateMany.mockResolvedValue({ count: 1 });
    await applyProposal(write, "p1");
    expect(writes()).toHaveLength(1);
    expect(m.record.mock.calls[0][0].data).toMatchObject({ action: "UPDATE", resource: "triggers", status: "SUCCESS" });
  });
  it("não aplica se o item mudou, nem duas vezes", async () => {
    m.findFirst.mockResolvedValue({ ...proposal, before: { ...trigger, title: "Outro" } });
    await expect(applyProposal(write, "p1")).rejects.toMatchObject({ status: 409 });
    m.findFirst.mockResolvedValue(proposal);
    m.updateMany.mockResolvedValue({ count: 0 });
    await expect(applyProposal(write, "p1")).rejects.toMatchObject({ status: 409 });
    expect(writes()).toEqual([]);
  });
});
