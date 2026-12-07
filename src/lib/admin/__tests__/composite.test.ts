import { beforeEach, describe, expect, it, vi } from "vitest";

const z = vi.hoisted(() => ({ json: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: z.json, zendeskFetch: z.fetch }));

import { parseJob, showItem, updateItem } from "../api";
import { createUsers, ticketQuery, updateTicketTags } from "../bulk";
import { getResource } from "../resources";
import { planUndo } from "../undo";
import { ZendeskApiError } from "@/lib/zendesk/errors";

const conn = { id: "c1" } as never;
const def = (k: string) => getResource(k)!;
const writes: string[] = [];
const body = (i: RequestInit | undefined) => JSON.parse(String(i?.body ?? "null"));

beforeEach(() => {
  writes.length = 0;
  z.fetch.mockReset().mockImplementation(async (_c, path: string, init?: RequestInit) => { writes.push(`${init?.method} ${path}`); return new Response("{}"); });
  z.json.mockReset().mockImplementation(async (_c, path: string, init?: RequestInit) => {
    if (init?.method) writes.push(`${init.method} ${path} ${JSON.stringify(body(init))}`);
    if (path.startsWith("/api/v2/groups/7/memberships")) {
      return { group_memberships: [{ id: 11, user_id: 1, default: true }, { id: 12, user_id: 2, default: false }], users: [{ id: 1, name: "Ana" }, { id: 2, name: "Bia" }] };
    }
    if (path === "/api/v2/group_memberships") return { group_membership: { id: 99 } };
    if (path.startsWith("/api/v2/users/5/group_memberships")) return { group_memberships: [{ id: 21, group_id: 7, default: true }] };
    if (path.startsWith("/api/v2/users/5/organization_memberships")) return { organization_memberships: [] };
    if (path.includes("/identities")) throw new ZendeskApiError(403, "x");
    if (path.startsWith("/api/v2/users/5")) return { user: { id: 5, name: "U", role: "agent" } };
    return { group: { id: 7, name: "N2" } };
  });
});

describe("grupo com membros como um documento", () => {
  it("lê os membros com nomes", async () => {
    expect((await showItem(conn, def("groups"), "7")).members).toEqual([{ user_id: 1, name: "Ana", default: true }, { user_id: 2, name: "Bia", default: false }]);
  });
  it("salvar só membros aplica as diferenças, sem PUT no grupo, com resultado por item", async () => {
    const r = await updateItem(conn, def("groups"), "7", { members: [{ user_id: 2, default: true }, { user_id: 3, default: false }] });
    expect(writes).toEqual([
      "DELETE /api/v2/group_memberships/11",
      'POST /api/v2/group_memberships {"group_membership":{"group_id":7,"user_id":3}}',
      "PUT /api/v2/users/2/group_memberships/12/make_default {}",
    ].map((w) => (w.startsWith("PUT") ? "PUT /api/v2/users/2/group_memberships/12/make_default" : w)));
    expect(r.membership_report).toHaveLength(3);
  });
});

describe("usuário", () => {
  it("identidades indisponíveis não impedem a leitura", async () => {
    expect(await showItem(conn, def("users"), "5")).toMatchObject({ group_ids: [7], default_group_id: 7, organization_ids: [], identities: [] });
  });
  it("senha nunca é enviada; associações não vão no corpo", async () => {
    await updateItem(conn, def("users"), "5", { name: "Novo", password: "segredo", group_ids: [7], identities: [] });
    expect(writes[0]).toBe('PUT /api/v2/users/5 {"user":{"name":"Novo"}}');
    expect(writes.join()).not.toContain("segredo");
  });
  it("desfazer restaura só o que mudou (não reenvia e-mail)", () => {
    const plan = planUndo({ resource: "users", resourceId: "5", action: "UPDATE", status: "SUCCESS", before: { id: 5, email: "a@x.com", suspended: false }, after: { id: 5, email: "a@x.com", suspended: true } });
    expect(plan).toEqual({ ok: true, kind: "update", id: "5", payload: { suspended: false } });
  });
});

describe("lotes", () => {
  it("tags são acrescentadas/removidas sem sobrescrever e o job traz o resultado por item", async () => {
    z.json.mockResolvedValue({ job_status: { id: "j1", status: "queued", results: [{ id: 1, success: true, status: "Updated" }, { id: 2, success: false, error: "TicketUpdateFailed" }] } });
    expect(await updateTicketTags(conn, "remove", ["velha"], ["1", "2"])).toBe("j1");
    expect(z.json.mock.calls[0][1]).toBe("/api/v2/tickets/update_many?ids=1,2");
    expect(body(z.json.mock.calls[0][2])).toEqual({ ticket: { remove_tags: ["velha"] } });
    expect(parseJob(await z.json())?.results).toEqual([{ id: "1", success: true, status: "Updated" }, { id: "2", success: false, status: "TicketUpdateFailed" }]);
  });
  it("busca sempre restrita a tickets", () => {
    expect(ticketQuery("type:user status:open")).toBe("type:ticket status:open");
  });
  it("sem importação em massa, cria um a um e informa cada falha", async () => {
    z.json.mockImplementation(async (_c, path: string, init: RequestInit) => {
      if (path.endsWith("create_many")) throw new ZendeskApiError(403, "x");
      if (body(init).user.email === "b@x.com") throw new ZendeskApiError(422, "x", JSON.stringify({ details: { email: [{ description: "já em uso" }] } }));
      return { user: {} };
    });
    const r = await createUsers(conn, [{ name: "A", email: "a@x.com", role: "end-user" }, { name: "B", email: "b@x.com", role: "end-user" }]);
    expect(r.results.map((x) => x.success)).toEqual([true, false]);
    expect(r.results[1].status).toContain("já em uso");
  });
});
