import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "./memory-store";
import { sha256Hex } from "../tokens";

process.env.APP_URL = "https://zendesk-companion.vercel.app";

// Banco fake mínimo (aplica os filtros de userId de verdade, para provar o isolamento).
const db = vi.hoisted(() => {
  type Conn = { id: string; userId: string; subdomain: string; confirmedAt: Date | null; needsReconnect: boolean; createdAt: Date };
  const state = {
    conns: [] as Conn[],
    notes: [] as { connectionId: string; zendeskTicketId: string; kind: string; body: string }[],
    drafts: [] as { id: string; connectionId: string; ticketId: string; body: string; status: string; source: string }[],
  };
  const prisma = {
    zendeskConnection: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        state.conns.filter((c) => c.userId === where.userId && c.confirmedAt).sort((a, b) => +a.createdAt - +b.createdAt),
    },
    ticketNote: { create: async ({ data }: { data: (typeof state.notes)[number] }) => { state.notes.push(data); return { id: `n${state.notes.length}`, ...data }; } },
    ticketDraft: {
      create: async ({ data }: { data: Omit<(typeof state.drafts)[number], "id"> }) => { const d = { id: `d${state.drafts.length + 1}`, ...data }; state.drafts.push(d); return d; },
    },
    userSettings: { findUnique: async () => null },
    user: { findUnique: async () => ({ email: "a@example.com" }) },
  };
  return { state, prisma };
});
vi.mock("@/lib/db", () => ({ prisma: db.prisma }));

import { handleMcpRequest } from "../handler";
import { addNote, listConnections, saveDraftReply, ToolError } from "../tools";

const NOW = Date.now();
const ACCESS = "T".repeat(43);

async function seedToken(store: MemoryStore, userId: string, scope: string, access = ACCESS) {
  await store.createToken({
    accessHash: sha256Hex(access), refreshHash: sha256Hex(access + "r"), clientId: "c1", userId, scope,
    expiresAt: new Date(NOW + 3600_000), refreshExpiresAt: new Date(NOW + 9e9),
  });
}
const rpc = (body: unknown, token?: string) =>
  new Request("https://zendesk-companion.vercel.app/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const deps = (store: MemoryStore) => ({ store, userEmail: async () => "a@example.com" });

beforeEach(() => {
  db.state.conns = [
    { id: "cA", userId: "userA", subdomain: "acme", confirmedAt: new Date(), needsReconnect: false, createdAt: new Date(1) },
    { id: "cB", userId: "userB", subdomain: "globex", confirmedAt: new Date(), needsReconnect: false, createdAt: new Date(2) },
  ];
  db.state.notes = [];
  db.state.drafts = [];
  process.env.MCP_ALLOWED_EMAILS = "a@example.com"; // hermético: não depende do .env local
});

describe("/api/mcp: autenticação", () => {
  it("sem token → 401 com WWW-Authenticate apontando para o resource metadata", async () => {
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }), deps(new MemoryStore()));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe('Bearer resource_metadata="https://zendesk-companion.vercel.app/.well-known/oauth-protected-resource"');
  });
  it("token inválido ou expirado → 401", async () => {
    const store = new MemoryStore();
    await store.createToken({ accessHash: sha256Hex("E".repeat(43)), refreshHash: "x", clientId: "c", userId: "userA", scope: "tickets:read", expiresAt: new Date(NOW - 1), refreshExpiresAt: new Date(NOW + 1e9) });
    for (const t of ["Z".repeat(43), "E".repeat(43)]) {
      const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, t), deps(store));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
    }
  });
  it("e-mail fora de MCP_ALLOWED_EMAILS → 403 mesmo com token válido", async () => {
    const store = new MemoryStore();
    await seedToken(store, "userA", "tickets:read");
    process.env.MCP_ALLOWED_EMAILS = "outra@example.com";
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ACCESS), deps(store));
    expect(res.status).toBe(403);
  });
});

describe("/api/mcp: protocolo (stateless)", () => {
  it("lista exatamente as 5 tools e nenhuma publica na Zendesk; prompt responder_ticket existe", async () => {
    const store = new MemoryStore();
    await seedToken(store, "userA", "tickets:read notes:write drafts:write");
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ACCESS), deps(store));
    expect(res.status).toBe(200);
    const names = ((await res.json()).result.tools as { name: string }[]).map((t) => t.name).sort();
    expect(names).toEqual(["add_note", "get_ticket_context", "list_connections", "list_my_tickets", "save_draft_reply", "search_tickets"]);

    const p = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 2, method: "prompts/list" }, ACCESS), deps(store));
    expect(((await p.json()).result.prompts as { name: string }[]).map((x) => x.name)).toEqual(["responder_ticket"]);
  });
  it("tools/call executa no contexto do dono do token e devolve texto + structuredContent", async () => {
    const store = new MemoryStore();
    await seedToken(store, "userA", "tickets:read notes:write drafts:write");
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_connections", arguments: {} } }, ACCESS), deps(store));
    const r = (await res.json()).result;
    expect(r.content[0].text).toContain("acme");
    expect(r.content[0].text).not.toContain("globex");
    expect(r.structuredContent.connections).toHaveLength(1);
  });
  it("valida inputs com zod (ticketId não numérico)", async () => {
    const store = new MemoryStore();
    await seedToken(store, "userA", "tickets:read notes:write drafts:write");
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "save_draft_reply", arguments: { ticketId: "abc", body: "x" } } }, ACCESS), deps(store));
    const r = (await res.json()).result;
    expect(r.isError).toBe(true);
    expect(db.state.drafts).toHaveLength(0);
  });
});

describe("tools: isolamento por usuário e escopos", () => {
  const A = { userId: "userA", scopes: ["tickets:read", "notes:write", "drafts:write"] };

  it("list_connections só devolve as conexões do próprio usuário", async () => {
    const out = await listConnections(A);
    expect((out.data.connections as { subdomain: string }[]).map((c) => c.subdomain)).toEqual(["acme"]);
  });
  it("add_note e save_draft_reply usam a única conexão do usuário", async () => {
    await addNote(A, { ticketId: "10", kind: "NOTE", content: "ok" });
    await saveDraftReply(A, { ticketId: "10", body: "Olá" });
    expect(db.state.notes[0]).toMatchObject({ connectionId: "cA", zendeskTicketId: "10", kind: "NOTE" });
    expect(db.state.drafts[0]).toMatchObject({ connectionId: "cA", ticketId: "10", status: "PENDING", source: "claude-mcp" });
  });
  it("com mais de uma instância, ação em ticket exige dizer qual", async () => {
    db.state.conns.push({ id: "cA2", userId: "userA", subdomain: "vulcabrs", confirmedAt: new Date(), needsReconnect: false, createdAt: new Date(3) });
    await expect(addNote(A, { ticketId: "10", kind: "NOTE", content: "x" })).rejects.toThrow(/acme, vulcabrs/);
    await expect(saveDraftReply(A, { ticketId: "10", body: "x" })).rejects.toThrow(/mais de uma/);
    expect(db.state.notes.length + db.state.drafts.length).toBe(0);
    await saveDraftReply(A, { ticketId: "10", body: "Olá", connection: "vulcabrs" });
    expect(db.state.drafts[0]).toMatchObject({ connectionId: "cA2" });
  });
  it("não grava em conexão de outro usuário (por id nem por subdomínio)", async () => {
    for (const ref of ["cB", "globex"]) {
      await expect(addNote(A, { ticketId: "10", kind: "NOTE", content: "x", connection: ref })).rejects.toBeInstanceOf(ToolError);
      await expect(saveDraftReply(A, { ticketId: "10", body: "x", connection: ref })).rejects.toBeInstanceOf(ToolError);
    }
    expect(db.state.notes).toHaveLength(0);
    expect(db.state.drafts).toHaveLength(0);
  });
  it("respeita escopos: sem notes:write/drafts:write nada é gravado", async () => {
    const ro = { userId: "userA", scopes: ["tickets:read"] };
    await expect(addNote(ro, { ticketId: "10", kind: "NOTE", content: "x" })).rejects.toThrow(/notes:write/);
    await expect(saveDraftReply(ro, { ticketId: "10", body: "x" })).rejects.toThrow(/drafts:write/);
    expect(db.state.notes.length + db.state.drafts.length).toBe(0);
  });
});
