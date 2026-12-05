"use server";

import { signIn, signOut, loginProviders, type LoginProviderId } from "@/lib/auth";
import { safeNext } from "@/lib/mcp/next-url";

/** `next`: volta para o /authorize do MCP depois do login (validado por safeNext). */
export async function signInWith(provider: LoginProviderId, next?: string) {
  if (!loginProviders.some((p) => p.id === provider)) throw new Error("Provedor de login não configurado");
  await signIn(provider, { redirectTo: safeNext(next) ?? "/connect" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
