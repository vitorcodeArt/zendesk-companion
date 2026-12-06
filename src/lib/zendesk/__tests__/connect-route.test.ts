import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireUserId: vi.fn().mockResolvedValue("u1") }));
vi.mock("@/lib/db", () => ({ prisma: { zendeskConnection: { findUnique: vi.fn().mockResolvedValue(null) } } }));

import { GET, POST } from "@/app/api/zendesk/connect/route";

beforeEach(() => {
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("ZENDESK_CLIENT_ID", "global-id");
  vi.stubEnv("ZENDESK_CLIENT_SECRET", "global-secret");
  vi.stubEnv("ZENDESK_REDIRECT_URI", "https://app.test/api/zendesk/oauth/callback");
});

const post = (fields: Record<string, string>) =>
  POST(new NextRequest("https://app.test/api/zendesk/connect", { method: "POST", body: new URLSearchParams(fields) }));

describe("início do OAuth da Zendesk", () => {
  // A CSP `form-action` bloqueia redirect HTTP de formulário para fora do app
  it("não responde com redirect HTTP: sai por meta refresh, com os cookies do fluxo", async () => {
    for (const res of [await post({ subdomain: "acme", admin: "on" }), await GET(new NextRequest("https://app.test/api/zendesk/connect?subdomain=acme"))]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(await res.text()).toContain('content="0;url=https://acme.zendesk.com/oauth/authorizations/new?');
      expect(res.cookies.get("zd_oauth_state")?.value).toBeTruthy();
    }
  });
  it("não expõe o client secret na página", async () => {
    const res = await post({ subdomain: "acme", clientId: "meu-id", clientSecret: "segredo-proprio" });
    expect(await res.text()).not.toContain("segredo-proprio");
  });
  it("subdomínio inválido volta para o app", async () => {
    const res = await post({ subdomain: "a.com/x" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://app.test/connect?error=oauth");
  });
});
