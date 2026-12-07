import { afterEach, describe, expect, it, vi } from "vitest";
import { sunshineGet, segment, SunshineError } from "../client";
import * as shape from "../shape";

const auth = { subdomain: "vulcabrs", appId: "5f0000000000000000000000", keyId: "app_1", secret: "s3gredo-muito-longo" };
afterEach(() => vi.unstubAllGlobals());

describe("sunshineGet", () => {
  it("só faz GET no /sc da própria instância, com Basic", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"app":{}}'));
    vi.stubGlobal("fetch", fetch);
    await sunshineGet(auth, "/conversations", { "filter[userId]": "u 1" });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe("https://vulcabrs.zendesk.com/sc/v2/apps/5f0000000000000000000000/conversations?filter%5BuserId%5D=u+1");
    expect(init.method).toBeUndefined();
    expect(init.redirect).toBe("error");
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("app_1:s3gredo-muito-longo").toString("base64")}`);
  });
  it("recusa identificadores que mudariam o caminho", () => {
    for (const bad of ["..", ".", "a/b", "a?b", "a%2f", "", "a b"]) expect(() => segment(bad)).toThrow(SunshineError);
    expect(segment("+5511999@x.com")).toBe("%2B5511999%40x.com");
  });
  it("erro da API não carrega a chave", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 401 })));
    await expect(sunshineGet(auth)).rejects.toThrow(/Key ID e o Secret/);
  });
});

describe("lista fechada de campos", () => {
  it("canais e webhooks não repassam segredos", () => {
    const c = shape.channel({ id: "i1", type: "whatsapp", displayName: "SAC", status: "active", phoneNumber: "+55", accountManagementAccessToken: "TOKEN", secret: "X" });
    expect(c).toEqual({ id: "i1", type: "whatsapp", name: "SAC", status: "active", phoneNumber: "+55" });
    const w = shape.webhook({ id: "w1", target: "https://u:p@ex.com/h?token=abc&a=1", triggers: ["conversation:message"], secret: "ASSINATURA", version: "v2" });
    expect(JSON.stringify(w)).not.toMatch(/ASSINATURA|abc|:p@/);
    expect(w.target).toContain("a=1");
  });
  it("cliente: sem raw, sem id do SDK; mídia só https", () => {
    const c = shape.client({ type: "sdk", externalId: "device-id", info: { currentUrl: "https://loja/x", segredo: "z" }, raw: { token: "t" } });
    expect(c).toMatchObject({ externalId: null, info: { currentUrl: "https://loja/x" } });
    expect(JSON.stringify(c)).not.toMatch(/segredo|token/);
    expect(shape.chatMessage({ id: "m", author: { type: "user" }, content: { type: "image", mediaUrl: "javascript:x" } }).mediaUrl).toBeNull();
  });
});
