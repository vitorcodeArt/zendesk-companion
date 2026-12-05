import { parseEmailList } from "@/lib/env";

/**
 * Login restrito: só e-mails em ALLOWED_LOGIN_EMAILS entram.
 * Lista vazia: em produção bloqueia todos (falha fechada); em dev libera, para facilitar testes locais.
 */
export function isLoginAllowed(email: string | null | undefined, raw = process.env.ALLOWED_LOGIN_EMAILS, production = process.env.NODE_ENV === "production") {
  const list = parseEmailList(raw);
  if (list.length === 0) return !production;
  return Boolean(email) && list.includes(email!.trim().toLowerCase());
}

/** MCP_ALLOWED_EMAILS: quem pode autorizar o Claude (e usar tokens já emitidos). Mesma regra de lista vazia do login. */
export function isMcpAllowed(email: string | null | undefined, raw = process.env.MCP_ALLOWED_EMAILS, production = process.env.NODE_ENV === "production") {
  return isLoginAllowed(email, raw, production);
}
