import { prisma } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { ZendeskAuthType } from "@/generated/prisma/enums";
import { assertValidCredentials } from "./validation";

export type ZendeskProfile = {
  id: number | string;
  name: string;
  email: string;
  role: string;
};

export class InvalidCredentialsError extends Error {}

/** Valida o par e-mail/token em GET /api/v2/users/me. Não loga credenciais. */
export async function verifyApiToken(
  subdomain: string,
  email: string,
  token: string,
): Promise<ZendeskProfile> {
  let res: Response;
  try {
    res = await fetch(`https://${subdomain}.zendesk.com/api/v2/users/me.json`, {
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${email}/token:${token}`).toString("base64")}`,
      },
      redirect: "error",
    });
  } catch {
    throw new InvalidCredentialsError("Não foi possível acessar essa instância Zendesk. Verifique o subdomínio.");
  }
  if (res.status === 401) throw new InvalidCredentialsError("E-mail ou token inválido");
  if (!res.ok) throw new InvalidCredentialsError(`A Zendesk respondeu com erro ${res.status}. Verifique o subdomínio.`);

  const { user } = (await res.json()) as { user?: ZendeskProfile };
  if (!user) throw new InvalidCredentialsError("Resposta inesperada da Zendesk");
  if (user.role === "end-user") {
    throw new InvalidCredentialsError("Esse usuário é um usuário final (end-user); é necessário ser agente ou admin.");
  }
  if (user.email?.toLowerCase() !== email.toLowerCase()) {
    throw new InvalidCredentialsError("O e-mail retornado pela Zendesk é diferente do informado. Use o e-mail do dono do token.");
  }
  return user;
}

export type UpsertResult =
  /** `confirmed`: a conexão já existia e passou pelo "É você?" antes. */
  { status: "saved"; connectionId: string; confirmed: boolean } | { status: "needs-confirmation" };

/**
 * Cria ou atualiza a conexão (userId, subdomain). A linha é atualizada no lugar,
 * então TrackedView, TicketCache e TicketNote (que pertencem à conexão) são preservados.
 */
export async function upsertApiTokenConnection(args: {
  userId: string;
  subdomain: string;
  email: string;
  token: string;
  profile: ZendeskProfile;
  replaceOAuth: boolean;
  /** "Conexão de administração" (habilita /admin se o papel for admin). Omitido: mantém o atual. */
  isAdminConnection?: boolean;
}): Promise<UpsertResult> {
  const { userId, subdomain, email, token, profile, replaceOAuth, isAdminConnection } = args;
  const existing = await prisma.zendeskConnection.findUnique({
    where: { userId_subdomain: { userId, subdomain } },
  });
  if (existing?.authType === ZendeskAuthType.OAUTH && !replaceOAuth) {
    return { status: "needs-confirmation" };
  }
  const data = {
    authType: ZendeskAuthType.API_TOKEN,
    apiEmail: email,
    apiTokenEnc: encrypt(token),
    accessTokenEnc: null,
    refreshTokenEnc: null,
    tokenExpiresAt: null,
    oauthClientId: null,
    oauthClientSecretEnc: null,
    ...(isAdminConnection === undefined ? {} : { isAdminConnection }),
    zendeskUserId: String(profile.id),
    zendeskName: profile.name,
    zendeskEmail: profile.email,
    zendeskRole: profile.role,
    needsReconnect: false,
  };
  assertValidCredentials(data);
  const conn = await prisma.zendeskConnection.upsert({
    where: { userId_subdomain: { userId, subdomain } },
    create: { userId, subdomain, ...data },
    update: data,
  });
  return { status: "saved", connectionId: conn.id, confirmed: Boolean(conn.confirmedAt) };
}

export async function upsertOAuthConnection(args: {
  userId: string;
  subdomain: string;
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  profile: ZendeskProfile;
  /** Marca como "Conexão de administração" (escopo read write). Omitido: mantém o valor atual. */
  isAdminConnection?: boolean;
  /** OAuth client próprio da conexão. Omitido: mantém o atual (ou usa os globais). */
  oauthClient?: { clientId: string; clientSecret: string };
}) {
  const { userId, subdomain, accessToken, refreshToken, expiresIn, profile, isAdminConnection, oauthClient } = args;
  const data = {
    ...(isAdminConnection === undefined ? {} : { isAdminConnection }),
    ...(oauthClient ? { oauthClientId: oauthClient.clientId, oauthClientSecretEnc: encrypt(oauthClient.clientSecret) } : {}),
    authType: ZendeskAuthType.OAUTH,
    accessTokenEnc: encrypt(accessToken),
    refreshTokenEnc: refreshToken ? encrypt(refreshToken) : null,
    tokenExpiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null,
    apiEmail: null,
    apiTokenEnc: null,
    zendeskUserId: String(profile.id),
    zendeskName: profile.name,
    zendeskEmail: profile.email,
    zendeskRole: profile.role,
    needsReconnect: false,
  };
  assertValidCredentials(data);
  return prisma.zendeskConnection.upsert({
    where: { userId_subdomain: { userId, subdomain } },
    create: { userId, subdomain, ...data },
    update: data,
  });
}

/** Conexão recém-criada que ainda aguarda o "É você?" (passo 2). */
export function getPendingConnection(userId: string) {
  return prisma.zendeskConnection.findFirst({
    where: { userId, confirmedAt: null },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true, subdomain: true, authType: true, zendeskName: true,
      zendeskEmail: true, zendeskRole: true, zendeskUserId: true,
    },
  });
}

export async function hasConfirmedConnection(userId: string) {
  return (await prisma.zendeskConnection.count({ where: { userId, confirmedAt: { not: null } } })) > 0;
}
