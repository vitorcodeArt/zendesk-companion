"use server";

import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { isMcpAllowed } from "@/lib/auth-allowlist";
import { prisma } from "@/lib/db";
import { appUrl, grantedScopes } from "@/lib/mcp/config";
import { validateAuthorizeRequest } from "@/lib/mcp/authorize";
import { issueAuthCode } from "@/lib/mcp/oauth";
import { prismaStore } from "@/lib/mcp/store";

/**
 * "Permitir" / "Negar". Os parâmetros do pedido OAuth são revalidados aqui a partir da query original
 * (não confiamos no que a página renderizou) e o usuário/allowlist são checados de novo.
 */
export async function decideConsent(query: string, formData: FormData): Promise<void> {
  const userId = await requireUserId();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!isMcpAllowed(user?.email)) redirect("/oauth/consent?error=forbidden");

  const check = await validateAuthorizeRequest(prismaStore, new URLSearchParams(query));
  if (!check.ok) redirect("/oauth/consent?error=invalid_request");

  const back = new URL(check.redirectUri);
  back.searchParams.set("state", check.state);
  back.searchParams.set("iss", appUrl());

  if (formData.get("decision") !== "allow") {
    back.searchParams.set("error", "access_denied");
    back.searchParams.set("error_description", "O usuário negou o acesso");
    redirect(back.toString());
  }

  const isAdmin = (await prisma.zendeskConnection.count({ where: { userId, isAdminConnection: true, zendeskRole: "admin", confirmedAt: { not: null } } })) > 0;
  const code = await issueAuthCode(prismaStore, {
    clientId: check.client.clientId,
    userId,
    redirectUri: check.redirectUri,
    codeChallenge: check.codeChallenge,
    scope: grantedScopes(check.scopes, isAdmin ? formData.getAll("admin_scope").map(String) : []).join(" "),
    resource: check.resource,
  });
  back.searchParams.set("code", code);
  redirect(back.toString());
}
