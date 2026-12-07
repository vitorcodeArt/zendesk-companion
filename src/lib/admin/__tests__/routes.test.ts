import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const m = vi.hoisted(() => ({ session: null as { user?: { id: string } } | null, require: vi.fn(), listAll: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.session) }));
vi.mock("../access", () => ({ requireAdminConnection: m.require }));
vi.mock("../api", async (orig) => ({ ...(await orig<typeof import("../api")>()), listAll: m.listAll }));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { GET } from "@/app/api/admin/[connectionId]/resources/[resource]/route";
import { AdminHttpError } from "../errors";

const ROOT = path.join(process.cwd(), "src/app/api/admin");
function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? routes(p) : f === "route.ts" ? [p] : [];
  });
}
const ctx = (resource = "triggers") => ({ params: Promise.resolve({ connectionId: "c1", resource }) }) as never;
const req = () => new Request("http://x/api/admin/c1/resources/triggers") as never;

beforeEach(() => {
  m.session = { user: { id: "u1" } };
  m.require.mockReset().mockResolvedValue({ id: "c1" });
  m.listAll.mockReset().mockResolvedValue({ items: [{ id: 1 }], truncated: false });
});

describe("todas as rotas /api/admin/*", () => {
  it("passam pelo gate (sessão + posse + papel admin)", () => {
    const files = routes(ROOT);
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const handlers = src.match(/export async function (GET|POST|PUT|DELETE)/g) ?? [];
      expect(handlers.length, f).toBeGreaterThan(0);
      // um adminContext(...) por handler exportado
      expect((src.match(/adminContext\(/g) ?? []).length, f).toBeGreaterThanOrEqual(handlers.length);
      // toda escrita exige { write: true }; leituras via POST declaram `write: false /* leitura */`
      for (const h of src.matchAll(/export async function (POST|PUT|DELETE)[\s\S]*?adminContext\(([^)]*)\)/g)) {
        expect(h[2], `${f} ${h[1]}`).toMatch(/write: (true|false \/\* leitura)/);
      }
    }
  });
});

describe("gate nas rotas", () => {
  it("sem sessão → 401 e não consulta a Zendesk", async () => {
    m.session = null;
    const res = await GET(req(), ctx());
    expect(res.status).toBe(401);
    expect(m.require).not.toHaveBeenCalled();
    expect(m.listAll).not.toHaveBeenCalled();
  });
  it("agente → 403 com a mensagem do gate", async () => {
    m.require.mockRejectedValue(new AdminHttpError(403, "Seu papel em acme.zendesk.com é “agent”.", "not_admin_role"));
    const res = await GET(req(), ctx());
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "not_admin_role", error: expect.stringContaining("agent") });
    expect(m.listAll).not.toHaveBeenCalled();
  });
  it("conexão de outro usuário → 404", async () => {
    m.require.mockRejectedValue(new AdminHttpError(404, "Conexão não encontrada.", "not_found"));
    expect((await GET(req(), ctx())).status).toBe(404);
  });
  it("admin válido lista os itens do recurso", async () => {
    const res = await GET(req(), ctx());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ items: [{ id: 1 }], truncated: false });
    expect(m.require).toHaveBeenCalledWith("u1", "c1", {});
  });
  it("recurso 'em breve' ou inexistente → 404", async () => {
    expect((await GET(req(), ctx("dynamic-content"))).status).toBe(404);
    expect((await GET(req(), ctx("nao-existe"))).status).toBe(404);
  });
});
