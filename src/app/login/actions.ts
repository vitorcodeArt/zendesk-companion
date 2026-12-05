"use server";

import { signIn, signOut, loginProviders, type LoginProviderId } from "@/lib/auth";

export async function signInWith(provider: LoginProviderId) {
  if (!loginProviders.some((p) => p.id === provider)) throw new Error("Provedor de login não configurado");
  await signIn(provider, { redirectTo: "/connect" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
