import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { buildAuthorizeUrl, credsForConnection, globalOAuthCreds, oauthScope, type OAuthClientCreds } from "@/lib/zendesk/oauth";

const COOKIE = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };

type Input = { subdomain: string; admin: boolean; keepAdmin?: boolean; clientId: string; clientSecret: string };

/**
 * Sai para a Zendesk por meta refresh em vez de redirect HTTP: o `form-action` da CSP vale para toda a cadeia de
 * redirects de um formulário (inclusive o SSO da instância, em domínios que não dá para listar).
 */
function leaveTo(url: string) {
  const href = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  return new NextResponse(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${href}"><title>Abrindo a Zendesk…</title></head><body><p>Abrindo a Zendesk… <a href="${href}">Continuar</a></p></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

async function start(req: NextRequest, input: Input) {
  const userId = await requireUserId();
  const fail = () => NextResponse.redirect(new URL("/connect?error=oauth", req.url), 303);
  const subdomain = input.subdomain.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,63}$/.test(subdomain)) return fail();

  // Credenciais: as digitadas > as da conexão existente (reconectar) > as globais.
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  if (Boolean(clientId) !== Boolean(clientSecret) || clientId.length > 200 || clientSecret.length > 500) return fail();

  const existing = await prisma.zendeskConnection.findUnique({ where: { userId_subdomain: { userId, subdomain } } });
  let creds: OAuthClientCreds | null = clientId ? { clientId, clientSecret } : null;
  let custom = Boolean(creds);
  if (!creds && existing) {
    const own = existing.oauthClientId && existing.oauthClientSecretEnc ? credsForConnection(existing) : null;
    creds = own;
    custom = Boolean(own);
  }
  creds ??= globalOAuthCreds();
  if (!creds) return fail();
  // Reconectar (GET) preserva o flag; o formulário POST define o flag explicitamente.
  const admin = input.admin || (input.keepAdmin === true && Boolean(existing?.isAdminConnection));

  const state = randomBytes(16).toString("hex");
  const res = leaveTo(buildAuthorizeUrl(subdomain, state, creds, oauthScope(admin)));
  res.cookies.set("zd_oauth_state", state, COOKIE);
  res.cookies.set("zd_oauth_sub", subdomain, COOKIE);
  // Config do fluxo (inclui o secret) viaja só num cookie httpOnly criptografado, nunca na URL.
  res.cookies.set("zd_oauth_cfg", encrypt(JSON.stringify({ admin, custom, clientId: creds.clientId, clientSecret: creds.clientSecret })), COOKIE);
  return res;
}

/** Compatível com o link/formulário antigo: só subdomínio (usa o client da conexão existente ou o global). */
export async function GET(req: NextRequest) {
  return start(req, { subdomain: req.nextUrl.searchParams.get("subdomain") ?? "", admin: false, keepAdmin: true, clientId: "", clientSecret: "" });
}

/** Formulário com OAuth client próprio e "Conexão de administração". Segredos vão no corpo, não na URL. */
export async function POST(req: NextRequest) {
  const f = await req.formData();
  const s = (k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");
  return start(req, { subdomain: s("subdomain"), admin: s("admin") === "on", clientId: s("clientId"), clientSecret: s("clientSecret") });
}
