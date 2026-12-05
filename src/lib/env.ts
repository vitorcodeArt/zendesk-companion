import { z } from "zod";

/** "a@x.com, B@y.com" -> ["a@x.com","b@y.com"] */
export function parseEmailList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

const empty = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(s: T) => z.preprocess(empty, s.optional());

const url = z.string().url();

const baseSchema = z.object({
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL deve começar com postgresql:// (connection string pooled do Neon; sem aspas ou prefixos como psql)"),
  DATABASE_URL_UNPOOLED: optional(z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL_UNPOOLED deve começar com postgresql:// (connection string direta do Neon)")),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET é obrigatória (openssl rand -base64 32)"),
  AUTH_URL: optional(url),
  APP_URL: z.string().url("APP_URL deve ser uma URL (ex.: https://seu-dominio.com)"),
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "ENCRYPTION_KEY deve ter 32 bytes em base64 (openssl rand -base64 32)"),
  ALLOWED_LOGIN_EMAILS: z.string().default(""),
  MCP_ALLOWED_EMAILS: optional(z.string()),
  AUTH_GOOGLE_ID: optional(z.string()),
  AUTH_GOOGLE_SECRET: optional(z.string()),
  AUTH_GITHUB_ID: optional(z.string()),
  AUTH_GITHUB_SECRET: optional(z.string()),
  AUTH_MICROSOFT_ENTRA_ID_ID: optional(z.string()),
  AUTH_MICROSOFT_ENTRA_ID_SECRET: optional(z.string()),
  AUTH_MICROSOFT_ENTRA_ID_ISSUER: optional(z.string()),
  ZENDESK_CLIENT_ID: optional(z.string()),
  ZENDESK_CLIENT_SECRET: optional(z.string()),
});

export type Env = z.infer<typeof baseSchema>;

/**
 * Valida as variáveis. Em produção exige o conjunto completo (incluindo ao menos um provedor de login
 * e ALLOWED_LOGIN_EMAILS). Em dev, só exige o necessário para subir e deixa o resto opcional.
 * Lança Error com TODAS as falhas de uma vez (sem incluir valores, só nomes e dicas).
 */
export function parseEnv(source: Record<string, string | undefined>, production: boolean): Env {
  const schema = production
    ? baseSchema
        .refine((e) => parseEmailList(e.ALLOWED_LOGIN_EMAILS).length > 0, {
          path: ["ALLOWED_LOGIN_EMAILS"],
          message: "ALLOWED_LOGIN_EMAILS é obrigatória em produção (e-mails separados por vírgula)",
        })
        .refine((e) => parseEmailList(e.MCP_ALLOWED_EMAILS).length > 0, {
          path: ["MCP_ALLOWED_EMAILS"],
          message: "MCP_ALLOWED_EMAILS é obrigatória em produção (e-mails que podem conectar o Claude via MCP)",
        })
        .refine(
          (e) =>
            Boolean(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET) ||
            Boolean(e.AUTH_GITHUB_ID && e.AUTH_GITHUB_SECRET) ||
            Boolean(e.AUTH_MICROSOFT_ENTRA_ID_ID && e.AUTH_MICROSOFT_ENTRA_ID_SECRET),
          { path: ["AUTH_GITHUB_ID"], message: "Configure ao menos um provedor de login (GitHub, Google ou Microsoft): ID e SECRET" },
        )
        .refine((e) => !(e.ZENDESK_CLIENT_ID && !e.ZENDESK_CLIENT_SECRET) && !(!e.ZENDESK_CLIENT_ID && e.ZENDESK_CLIENT_SECRET), {
          path: ["ZENDESK_CLIENT_SECRET"],
          message: "ZENDESK_CLIENT_ID e ZENDESK_CLIENT_SECRET devem ser definidos juntos",
        })
        .refine((e) => !e.APP_URL.startsWith("http://") || /^http:\/\/(localhost|127\.0\.0\.1)/.test(e.APP_URL), {
          path: ["APP_URL"],
          message: "APP_URL deve usar https em produção",
        })
    : baseSchema.partial({ APP_URL: true, AUTH_SECRET: true });

  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`);
    throw new Error(`Variáveis de ambiente inválidas:\n${lines.join("\n")}`);
  }
  return result.data as Env;
}

let cached: Env | undefined;

/** Valida uma vez (chamado no boot do servidor em src/instrumentation.ts). */
export function validateEnv(): Env {
  return (cached ??= parseEnv(process.env, process.env.NODE_ENV === "production"));
}
