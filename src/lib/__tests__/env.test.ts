import { describe, expect, it } from "vitest";
import { parseEnv, parseEmailList } from "../env";
import { isLoginAllowed } from "../auth-allowlist";

const key = Buffer.alloc(32, 1).toString("base64");
const prod = {
  DATABASE_URL: "postgresql://u:p@ep-x-pooler.neon.tech/db?sslmode=require",
  DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-x.neon.tech/db?sslmode=require",
  AUTH_SECRET: "x".repeat(32),
  APP_URL: "https://app.example.com",
  ENCRYPTION_KEY: key,
  ALLOWED_LOGIN_EMAILS: "me@example.com",
  MCP_ALLOWED_EMAILS: "me@example.com",
  AUTH_GITHUB_ID: "id",
  AUTH_GITHUB_SECRET: "secret",
};

describe("parseEnv", () => {
  it("aceita configuração de produção completa", () => {
    expect(parseEnv(prod, true).APP_URL).toBe("https://app.example.com");
  });
  it("lista todas as faltas sem vazar valores", () => {
    const secret = "super-secret-value-123456";
    const run = () => parseEnv({ AUTH_SECRET: secret, ENCRYPTION_KEY: "curta" }, true);
    expect(run).toThrow(/DATABASE_URL/);
    expect(run).toThrow(/ENCRYPTION_KEY/);
    expect(run).toThrow(/APP_URL/);
    try { run(); } catch (e) { expect(String(e)).not.toContain(secret); }
  });
  it("exige provedor de login, allowlist e https em produção", () => {
    expect(() => parseEnv({ ...prod, AUTH_GITHUB_ID: "", AUTH_GITHUB_SECRET: "" }, true)).toThrow(/provedor/);
    expect(() => parseEnv({ ...prod, ALLOWED_LOGIN_EMAILS: " " }, true)).toThrow(/ALLOWED_LOGIN_EMAILS/);
    expect(() => parseEnv({ ...prod, APP_URL: "http://app.example.com" }, true)).toThrow(/https/);
    expect(() => parseEnv({ ...prod, MCP_ALLOWED_EMAILS: "" }, true)).toThrow(/MCP_ALLOWED_EMAILS/);
  });
  it("recusa connection string com esquema inválido (ex.: faltando o 'p')", () => {
    expect(() => parseEnv({ ...prod, DATABASE_URL: "ostgresql://u:p@host/db" }, true)).toThrow(/DATABASE_URL deve começar/);
    expect(() => parseEnv({ ...prod, DATABASE_URL_UNPOOLED: "x://y" }, true)).toThrow(/DATABASE_URL_UNPOOLED/);
  });
  it("em dev só exige banco e chave", () => {
    expect(() => parseEnv({ DATABASE_URL: "postgresql://x", ENCRYPTION_KEY: key }, false)).not.toThrow();
    expect(() => parseEnv({ ENCRYPTION_KEY: key }, false)).toThrow(/DATABASE_URL/);
  });
});

describe("isLoginAllowed", () => {
  it("normaliza caixa e espaços", () => {
    expect(parseEmailList(" A@x.com , b@y.com,, ")).toEqual(["a@x.com", "b@y.com"]);
    expect(isLoginAllowed("ME@Example.com", "me@example.com", true)).toBe(true);
  });
  it("bloqueia e-mails fora da lista ou ausentes", () => {
    expect(isLoginAllowed("other@example.com", "me@example.com", true)).toBe(false);
    expect(isLoginAllowed(null, "me@example.com", true)).toBe(false);
  });
  it("lista vazia: bloqueia em produção, libera em dev", () => {
    expect(isLoginAllowed("a@x.com", "", true)).toBe(false);
    expect(isLoginAllowed("a@x.com", "", false)).toBe(true);
  });
});
