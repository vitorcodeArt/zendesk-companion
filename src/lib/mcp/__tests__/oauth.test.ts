import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "./memory-store";
import { authenticateBearer, handleTokenRequest, issueAuthCode } from "../oauth";
import { registerClient, OAuthError } from "../register";
import { validateAuthorizeRequest } from "../authorize";
import { isAllowedRedirectUri } from "../config";
import { pkceChallenge, sha256Hex, verifyPkce } from "../tokens";

process.env.APP_URL = "https://zendesk-companion.vercel.app";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const RESOURCE = "https://zendesk-companion.vercel.app/api/mcp";
const verifier = "a".repeat(43) + "-._~" + "B".repeat(10);
const form = (o: Record<string, string>) => new URLSearchParams(o);

describe("PKCE", () => {
  it("challenge = base64url(sha256(verifier)) (vetor da RFC 7636)", () => {
    const v = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(pkceChallenge(v)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(verifyPkce(v, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
  });
  it("rejeita verifier errado, curto ou challenge malformado", () => {
    const c = pkceChallenge(verifier);
    expect(verifyPkce(verifier, c)).toBe(true);
    expect(verifyPkce(verifier + "x", c)).toBe(false);
    expect(verifyPkce("curto", pkceChallenge("curto"))).toBe(false);
    expect(verifyPkce(verifier, "nao-e-um-challenge")).toBe(false);
  });
});

describe("DCR", () => {
  it("aceita as callbacks do Claude e devolve client_id (sem secret por padrão)", async () => {
    const store = new MemoryStore();
    const r = await registerClient(store, { redirect_uris: [CALLBACK], client_name: "Claude" }, false);
    expect(r.client_id).toMatch(/^mcp_/);
    expect(r).not.toHaveProperty("client_secret");
    expect(r.token_endpoint_auth_method).toBe("none");
    expect((await store.getClient(r.client_id))?.redirectUris).toEqual([CALLBACK]);
  });
  it("devolve client_secret (guardando só o hash) com client_secret_post", async () => {
    const store = new MemoryStore();
    const r = await registerClient(store, { redirect_uris: ["https://claude.com/api/mcp/auth_callback"], token_endpoint_auth_method: "client_secret_post" }, false);
    expect(typeof r.client_secret).toBe("string");
    const stored = await store.getClient(r.client_id);
    expect(stored?.secretHash).toBe(sha256Hex(r.client_secret as string));
    expect(JSON.stringify([...store.clients.values()])).not.toContain(r.client_secret as string);
  });
  it("rejeita redirect_uri fora da allowlist", async () => {
    const store = new MemoryStore();
    for (const uri of ["https://evil.example.com/cb", "https://claude.ai/api/mcp/auth_callback/../x", "http://localhost:3000/cb", "http://claude.ai/api/mcp/auth_callback"]) {
      await expect(registerClient(store, { redirect_uris: [uri] }, false)).rejects.toMatchObject({ code: "invalid_redirect_uri" });
    }
    expect(store.clients.size).toBe(0);
  });
  it("localhost só em development", () => {
    expect(isAllowedRedirectUri("http://localhost:6274/oauth/callback", true)).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:6274/oauth/callback", false)).toBe(false);
    expect(isAllowedRedirectUri("http://evil.com:6274/cb", true)).toBe(false);
  });
});

describe("authorize: validação dos parâmetros", () => {
  let store: MemoryStore;
  let clientId: string;
  const base = () => ({
    response_type: "code", client_id: clientId, redirect_uri: CALLBACK, state: "xyz",
    code_challenge: pkceChallenge(verifier), code_challenge_method: "S256",
  });
  beforeEach(async () => {
    store = new MemoryStore();
    clientId = (await registerClient(store, { redirect_uris: [CALLBACK] }, false)).client_id;
  });

  it("aceita um pedido válido (todos os escopos por padrão; resource opcional)", async () => {
    const r = await validateAuthorizeRequest(store, form({ ...base(), resource: RESOURCE }));
    expect(r.ok && r.scopes).toEqual(["tickets:read", "notes:write", "drafts:write"]);
  });
  it("redirect_uri/client_id inválidos nunca redirecionam", async () => {
    const a = await validateAuthorizeRequest(store, form({ ...base(), redirect_uri: "https://evil.example.com/cb" }));
    const b = await validateAuthorizeRequest(store, form({ ...base(), client_id: "nope" }));
    expect(a).toMatchObject({ ok: false, redirectable: false });
    expect(b).toMatchObject({ ok: false, redirectable: false });
  });
  it.each([
    ["sem PKCE", { code_challenge: "" }],
    ["PKCE plain", { code_challenge_method: "plain" }],
    ["sem state", { state: "" }],
    ["resource errado", { resource: "https://outro.example.com/api/mcp" }],
    ["escopo desconhecido", { scope: "tickets:read admin" }],
    ["response_type token", { response_type: "token" }],
  ])("erro redirecionável: %s", async (_n, patch) => {
    const r = await validateAuthorizeRequest(store, form({ ...base(), ...patch }));
    expect(r).toMatchObject({ ok: false, redirectable: true });
  });
});

describe("token: authorization_code", () => {
  let store: MemoryStore;
  let clientId: string;
  const NOW = 1_800_000_000_000;

  async function newCode(over: Partial<Parameters<typeof issueAuthCode>[1]> = {}, at = NOW) {
    return issueAuthCode(store, {
      clientId, userId: "u1", redirectUri: CALLBACK, codeChallenge: pkceChallenge(verifier),
      scope: "tickets:read notes:write", resource: RESOURCE, ...over,
    }, at);
  }
  const exchange = (code: string, o: Record<string, string> = {}, at = NOW + 1000) =>
    handleTokenRequest(store, form({ grant_type: "authorization_code", client_id: clientId, code, redirect_uri: CALLBACK, code_verifier: verifier, ...o }), at);

  beforeEach(async () => {
    store = new MemoryStore();
    clientId = (await registerClient(store, { redirect_uris: [CALLBACK] }, false)).client_id;
  });

  it("troca o code por tokens (access 1h, refresh 30d) e guarda só hashes", async () => {
    const code = await newCode();
    const t = await exchange(code);
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "tickets:read notes:write" });
    expect(t.access_token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes
    const rec = store.tokens[0];
    expect(rec.accessHash).toBe(sha256Hex(t.access_token));
    expect(rec.refreshHash).toBe(sha256Hex(t.refresh_token));
    expect(rec.expiresAt.getTime()).toBe(NOW + 1000 + 3600_000);
    expect(rec.refreshExpiresAt.getTime()).toBe(NOW + 1000 + 30 * 86400_000);
    expect(JSON.stringify(store.tokens)).not.toContain(t.access_token);
    expect([...store.codes.keys()]).toEqual([sha256Hex(code)]);
  });
  it("code é de uso único", async () => {
    const code = await newCode();
    await exchange(code);
    await expect(exchange(code)).rejects.toMatchObject({ code: "invalid_grant" });
    expect(store.tokens).toHaveLength(1);
  });
  it("code expira em 60s", async () => {
    const code = await newCode();
    await expect(exchange(code, {}, NOW + 61_000)).rejects.toMatchObject({ code: "invalid_grant", description: expect.stringContaining("expirado") });
  });
  it("valida code_verifier, redirect_uri e resource", async () => {
    await expect(exchange(await newCode(), { code_verifier: "z".repeat(50) })).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(exchange(await newCode(), { redirect_uri: "https://claude.com/api/mcp/auth_callback" })).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(exchange(await newCode(), { resource: "https://outro.example.com/api/mcp" })).rejects.toMatchObject({ code: "invalid_target" });
    await expect(exchange(await newCode(), { resource: RESOURCE })).resolves.toBeTruthy();
  });
  it("code de outro cliente é recusado", async () => {
    const other = (await registerClient(store, { redirect_uris: [CALLBACK] }, false)).client_id;
    const code = await newCode({ clientId: other });
    await expect(exchange(code)).rejects.toMatchObject({ code: "invalid_grant" });
  });
  it("client_secret_post exige o secret correto", async () => {
    const c = await registerClient(store, { redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_post" }, false);
    const code = await issueAuthCode(store, { clientId: c.client_id, userId: "u1", redirectUri: CALLBACK, codeChallenge: pkceChallenge(verifier), scope: "tickets:read", resource: RESOURCE }, NOW);
    const req = (secret?: string) => form({ grant_type: "authorization_code", client_id: c.client_id, code, redirect_uri: CALLBACK, code_verifier: verifier, ...(secret ? { client_secret: secret } : {}) });
    await expect(handleTokenRequest(store, req(), NOW + 1)).rejects.toMatchObject({ code: "invalid_client", status: 401 });
    await expect(handleTokenRequest(store, req("errado"), NOW + 1)).rejects.toMatchObject({ code: "invalid_client" });
    // o cliente é autenticado antes de consumir o code: tentativas com secret errado não o queimam
    await expect(handleTokenRequest(store, req(c.client_secret as string), NOW + 1)).resolves.toBeTruthy();
  });
  it("grant_type desconhecido", async () => {
    await expect(handleTokenRequest(store, form({ grant_type: "password" }))).rejects.toBeInstanceOf(OAuthError);
  });
});

describe("token: refresh_token (rotação)", () => {
  const NOW = 1_800_000_000_000;
  let store: MemoryStore;
  let clientId: string;
  async function firstTokens() {
    const code = await issueAuthCode(store, { clientId, userId: "u1", redirectUri: CALLBACK, codeChallenge: pkceChallenge(verifier), scope: "tickets:read notes:write", resource: RESOURCE }, NOW);
    return handleTokenRequest(store, form({ grant_type: "authorization_code", client_id: clientId, code, redirect_uri: CALLBACK, code_verifier: verifier }), NOW);
  }
  const refresh = (rt: string, at: number, extra: Record<string, string> = {}) =>
    handleTokenRequest(store, form({ grant_type: "refresh_token", client_id: clientId, refresh_token: rt, ...extra }), at);

  beforeEach(async () => {
    store = new MemoryStore();
    clientId = (await registerClient(store, { redirect_uris: [CALLBACK] }, false)).client_id;
  });

  it("rotaciona: o refresh antigo morre e o novo funciona; preserva a data da autorização", async () => {
    const t1 = await firstTokens();
    const t2 = await refresh(t1.refresh_token, NOW + 3600_000);
    expect(t2.refresh_token).not.toBe(t1.refresh_token);
    expect(t2.access_token).not.toBe(t1.access_token);
    expect(store.tokens[0].revokedAt).not.toBeNull();
    expect(store.tokens[1].createdAt).toEqual(store.tokens[0].createdAt);
    expect(await authenticateBearer(store, `Bearer ${t1.access_token}`, NOW + 3600_000 + 1)).toBeNull(); // antigo revogado
    expect(await authenticateBearer(store, `Bearer ${t2.access_token}`, NOW + 3600_000 + 1)).toMatchObject({ userId: "u1" });
  });
  it("reuso do refresh antigo derruba toda a autorização", async () => {
    const t1 = await firstTokens();
    const t2 = await refresh(t1.refresh_token, NOW + 10);
    await expect(refresh(t1.refresh_token, NOW + 20)).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(refresh(t2.refresh_token, NOW + 30)).rejects.toMatchObject({ code: "invalid_grant" });
    expect(store.tokens.every((t) => t.revokedAt)).toBe(true);
  });
  it("refresh expira em 30 dias", async () => {
    const t1 = await firstTokens();
    await expect(refresh(t1.refresh_token, NOW + 31 * 86400_000)).rejects.toMatchObject({ code: "invalid_grant" });
  });
  it("não permite ampliar escopos; permite reduzir", async () => {
    const t1 = await firstTokens();
    await expect(refresh(t1.refresh_token, NOW + 1, { scope: "drafts:write" })).rejects.toMatchObject({ code: "invalid_scope" });
    const t2 = await refresh(t1.refresh_token, NOW + 2, { scope: "tickets:read" });
    expect(t2.scope).toBe("tickets:read");
  });
});

describe("authenticateBearer", () => {
  it("rejeita ausente, malformado, desconhecido, expirado e revogado", async () => {
    const store = new MemoryStore();
    const NOW = 1_800_000_000_000;
    const access = "A".repeat(43);
    await store.createToken({ accessHash: sha256Hex(access), refreshHash: sha256Hex("r"), clientId: "c", userId: "u1", scope: "tickets:read", expiresAt: new Date(NOW + 1000), refreshExpiresAt: new Date(NOW + 9999) });
    expect(await authenticateBearer(store, null, NOW)).toBeNull();
    expect(await authenticateBearer(store, "Basic abc", NOW)).toBeNull();
    expect(await authenticateBearer(store, `Bearer ${"B".repeat(43)}`, NOW)).toBeNull();
    expect(await authenticateBearer(store, `Bearer ${access}`, NOW)).toMatchObject({ userId: "u1", scopes: ["tickets:read"] });
    expect(await authenticateBearer(store, `Bearer ${access}`, NOW + 2000)).toBeNull(); // expirado
    await store.revokeIfActive("t1");
    expect(await authenticateBearer(store, `Bearer ${access}`, NOW)).toBeNull(); // revogado
  });
});
