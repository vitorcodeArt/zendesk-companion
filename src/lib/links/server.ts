import { prisma } from "@/lib/db";

export type InstanceSummary = {
  id: string;
  subdomain: string;
  /** Conexão de administração com papel admin: dá para ler e propor configuração. */
  adminReady: boolean;
  readOnly: boolean;
  needsReconnect: boolean;
};

/** Instâncias confirmadas do usuário e qual é a de trabalho (se ainda existir). */
export async function userInstances(userId: string): Promise<{ instances: InstanceSummary[]; workConnectionId: string | null }> {
  const [rows, settings] = await Promise.all([
    prisma.zendeskConnection.findMany({ where: { userId, confirmedAt: { not: null } }, orderBy: { createdAt: "asc" } }),
    prisma.userSettings.findUnique({ where: { userId } }),
  ]);
  return {
    instances: rows.map((r) => ({
      id: r.id, subdomain: r.subdomain, adminReady: r.isAdminConnection && r.zendeskRole === "admin",
      readOnly: r.adminReadOnly, needsReconnect: r.needsReconnect,
    })),
    workConnectionId: rows.find((r) => r.id === settings?.workConnectionId)?.id ?? null,
  };
}

/** Instância do cliente vinculada à organização, só entre conexões do próprio usuário. */
export async function linkedInstance(userId: string, sourceConnectionId: string, organizationId: number | string | null | undefined) {
  if (organizationId == null) return null;
  return prisma.orgLink.findFirst({
    where: { sourceConnectionId, organizationId: String(organizationId), source: { userId }, target: { userId, confirmedAt: { not: null } } },
    include: { target: { select: { id: true, subdomain: true } } },
  });
}
