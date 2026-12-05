import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { isLoginAllowed } from "@/lib/auth-allowlist";

export type LoginProviderId = "google" | "github" | "microsoft-entra-id";

/** Só entram os provedores com credenciais no ambiente. */
const available = [
  { id: "google", label: "Google", enabled: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET), provider: Google },
  { id: "github", label: "GitHub", enabled: Boolean(process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET), provider: GitHub },
  {
    id: "microsoft-entra-id", label: "Microsoft",
    enabled: Boolean(process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET),
    provider: MicrosoftEntraID,
  },
] as const;

export const loginProviders = available.filter((p) => p.enabled).map((p) => ({ id: p.id as LoginProviderId, label: p.label }));

export const { handlers, auth: rawAuth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma as never),
  // Atrás da Vercel/proxy o host vem de X-Forwarded-Host.
  trustHost: true,
  session: { strategy: "database" },
  providers: available.filter((p) => p.enabled).map((p) => p.provider),
  callbacks: {
    /** Login restrito por e-mail (ALLOWED_LOGIN_EMAILS). Bloqueia antes de criar usuário/sessão. */
    signIn({ user, account, profile }) {
      // Google informa se o e-mail é verificado; não confie num e-mail não verificado.
      if (account?.provider === "google" && profile?.email_verified === false) return false;
      return isLoginAllowed(user.email ?? profile?.email);
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});

/**
 * Sessão atual. Chama `connection()` antes para marcar a leitura como dinâmica (o Auth.js usa
 * crypto/aleatoriedade, o que o prerender com Cache Components não aceita fora de request).
 */
export async function auth() {
  await connection();
  return rawAuth();
}

/** Use em páginas e Server Actions: toda action é alcançável via POST direto. */
export async function requireUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) redirect("/api/auth/signin");
  return session.user.id;
}
