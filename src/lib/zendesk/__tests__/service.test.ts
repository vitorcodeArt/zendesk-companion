import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, upsert } = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { findUnique, upsert } } }));

import { decrypt } from "@/lib/crypto";
import { assertValidCredentials, apiTokenInputSchema } from "../validation";
import { sanitize } from "../sanitize";
import { InvalidCredentialsError, upsertApiTokenConnection, verifyApiToken } from "../connection-service";

const me = (user: object, status = 200) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ user }), { status })));

beforeEach(() => {
  findUnique.mockReset();
  upsert.mockReset();
});

describe("verifyApiToken", () => {
  it("401 → E-mail ou token inválido", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401 })));
    await expect(verifyApiToken("acme", "a@b.com", "t")).rejects.toThrow("E-mail ou token inválido");
  });
  it("recusa end-user", async () => {
    me({ id: 1, name: "N", email: "a@b.com", role: "end-user" });
    await expect(verifyApiToken("acme", "a@b.com", "t")).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
  it("recusa e-mail divergente", async () => {
    me({ id: 1, name: "N", email: "outro@b.com", role: "agent" });
    await expect(verifyApiToken("acme", "a@b.com", "t")).rejects.toThrow(/diferente/);
  });
  it("sucesso devolve o perfil", async () => {
    me({ id: 1, name: "N", email: "A@b.com", role: "agent" });
    expect((await verifyApiToken("acme", "a@b.com", "t")).role).toBe("agent");
  });
});

describe("upsertApiTokenConnection", () => {
  const profile = { id: 9, name: "N", email: "a@b.com", role: "agent" };
  const args = { userId: "u", subdomain: "acme", email: "a@b.com", token: "tok", profile };

  it("pede confirmação se existe OAuth e não foi autorizado a substituir", async () => {
    findUnique.mockResolvedValue({ authType: "OAUTH" });
    expect(await upsertApiTokenConnection({ ...args, replaceOAuth: false })).toEqual({ status: "needs-confirmation" });
    expect(upsert).not.toHaveBeenCalled();
  });
  it("substitui no lugar (update), limpa OAuth e criptografa o token", async () => {
    findUnique.mockResolvedValue({ authType: "OAUTH" });
    upsert.mockResolvedValue({ id: "c1" });
    await upsertApiTokenConnection({ ...args, replaceOAuth: true });
    const { update, where } = upsert.mock.calls[0][0];
    expect(where).toEqual({ userId_subdomain: { userId: "u", subdomain: "acme" } });
    expect(update).toMatchObject({ authType: "API_TOKEN", accessTokenEnc: null, refreshTokenEnc: null, needsReconnect: false });
    expect(update.apiTokenEnc).not.toContain("tok");
    expect(decrypt(update.apiTokenEnc)).toBe("tok");
  });
});

describe("validação", () => {
  it("schema", () => {
    expect(apiTokenInputSchema.safeParse({ subdomain: "a-b1", email: "a@b.com", token: "x" }).success).toBe(true);
    expect(apiTokenInputSchema.safeParse({ subdomain: "a.b/c", email: "a@b.com", token: "x" }).success).toBe(false);
    expect(apiTokenInputSchema.safeParse({ subdomain: "a", email: "nope", token: "x" }).success).toBe(false);
    expect(apiTokenInputSchema.safeParse({ subdomain: "a", email: "a@b.com", token: " " }).success).toBe(false);
  });
  it("credenciais por tipo", () => {
    expect(() => assertValidCredentials({ authType: "OAUTH" })).toThrow();
    expect(() => assertValidCredentials({ authType: "OAUTH", accessTokenEnc: "x" })).not.toThrow();
    expect(() => assertValidCredentials({ authType: "API_TOKEN", apiEmail: "a" })).toThrow();
    expect(() => assertValidCredentials({ authType: "API_TOKEN", apiEmail: "a", apiTokenEnc: "x" })).not.toThrow();
  });
});

describe("sanitize", () => {
  it("remove header, e-mail/token e segredos", () => {
    const out = sanitize("Authorization: Basic YWJj== a@b.com/token:xyz Bearer abc.def tok123", ["tok123"]);
    expect(out).not.toMatch(/YWJj|xyz|abc\.def|tok123|a@b\.com/);
  });
});
