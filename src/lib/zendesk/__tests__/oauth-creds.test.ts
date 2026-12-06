import { afterEach, describe, expect, it, vi } from "vitest";
import { encrypt } from "@/lib/crypto";

vi.mock("@/lib/db", () => ({ prisma: {} }));
import { buildAuthorizeUrl, credsForConnection, oauthScope } from "../oauth";

afterEach(() => vi.unstubAllEnvs());

describe("OAuth por conexão", () => {
  it("usa o client da conexão (secret descriptografado) e cai nos globais quando vazio", () => {
    vi.stubEnv("ZENDESK_CLIENT_ID", "global-id");
    vi.stubEnv("ZENDESK_CLIENT_SECRET", "global-secret");
    expect(credsForConnection({ oauthClientId: "own-id", oauthClientSecretEnc: encrypt("own-secret") })).toEqual({
      clientId: "own-id", clientSecret: "own-secret",
    });
    expect(credsForConnection({ oauthClientId: null, oauthClientSecretEnc: null })).toEqual({
      clientId: "global-id", clientSecret: "global-secret",
    });
    // id sem secret não vale: usa o global
    expect(credsForConnection({ oauthClientId: "own-id", oauthClientSecretEnc: null })?.clientId).toBe("global-id");
  });
  it("sem client próprio e sem globais → null", () => {
    vi.stubEnv("ZENDESK_CLIENT_ID", "");
    vi.stubEnv("ZENDESK_CLIENT_SECRET", "");
    expect(credsForConnection({ oauthClientId: null, oauthClientSecretEnc: null })).toBeNull();
  });
  it("escopo: 'read write' só para conexão de administração", () => {
    expect(oauthScope(true)).toBe("read write");
    expect(oauthScope(false)).toBe("read");
  });
  it("URL de autorização usa o client e o escopo informados", () => {
    const u = new URL(buildAuthorizeUrl("acme", "st", { clientId: "cid", clientSecret: "s" }, "read write"));
    expect(u.host).toBe("acme.zendesk.com");
    expect(u.searchParams.get("client_id")).toBe("cid");
    expect(u.searchParams.get("scope")).toBe("read write");
    expect(u.toString()).not.toContain("secret");
  });
});
