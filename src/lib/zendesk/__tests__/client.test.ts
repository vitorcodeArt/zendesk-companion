import { beforeEach, describe, expect, it, vi } from "vitest";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { update, findUniqueOrThrow: vi.fn() } } }));
vi.mock("../oauth", () => ({ refreshOAuthToken: vi.fn() }));

import { encrypt } from "@/lib/crypto";
import { getAuthHeader, zendeskFetch, zendeskPaginate, type ConnectionAuth } from "../client";
import { ZendeskAuthError } from "../errors";

const api: ConnectionAuth = {
  id: "c1", subdomain: "acme", authType: "API_TOKEN", accessTokenEnc: null, tokenExpiresAt: null,
  apiEmail: "a@b.com", apiTokenEnc: encrypt("sekret"),
};
const oauth: ConnectionAuth = {
  ...api, authType: "OAUTH", apiEmail: null, apiTokenEnc: null, accessTokenEnc: encrypt("tok"),
};

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, ...init });

beforeEach(() => {
  vi.restoreAllMocks();
  update.mockReset();
});

describe("getAuthHeader", () => {
  it("API_TOKEN usa Basic base64(email/token:token)", async () => {
    const h = await getAuthHeader(api);
    expect(h).toBe(`Basic ${Buffer.from("a@b.com/token:sekret").toString("base64")}`);
  });
  it("OAUTH usa Bearer", async () => {
    expect(await getAuthHeader(oauth)).toBe("Bearer tok");
  });
});

describe("zendeskFetch", () => {
  it("401 com API_TOKEN marca needsReconnect e lança ZendeskAuthError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401 })));
    await expect(zendeskFetch(api, "/api/v2/tickets")).rejects.toBeInstanceOf(ZendeskAuthError);
    expect(update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { needsReconnect: true } });
  });

  it("429 respeita Retry-After e tenta de novo", async () => {
    vi.useFakeTimers();
    const f = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(json({ ok: 1 }));
    vi.stubGlobal("fetch", f);
    const p = zendeskFetch(oauth, "/api/v2/x");
    await vi.advanceTimersByTimeAsync(1999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2);
    expect((await p).status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("erro genérico não vaza credenciais", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("boom", { status: 500 })));
    const err = await zendeskFetch(api, "/api/v2/x").catch((e) => e);
    expect(String(err.message)).not.toMatch(/sekret|a@b\.com|Basic/);
  });

  it("recusa URL de outro host (não envia Authorization)", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(zendeskFetch(api, "https://evil.example/api")).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
});

describe("zendeskPaginate", () => {
  it("segue next_page até acabar, para os dois tipos", async () => {
    for (const conn of [api, oauth]) {
      const f = vi.fn()
        .mockResolvedValueOnce(json({ tickets: [1, 2], next_page: "https://acme.zendesk.com/api/v2/t?page=2" }))
        .mockResolvedValueOnce(json({ tickets: [3], next_page: null }));
      vi.stubGlobal("fetch", f);
      expect(await zendeskPaginate(conn, "/api/v2/t", "tickets")).toEqual([1, 2, 3]);
    }
  });
});
