import type { ZendeskConnection } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { zendeskJson } from "@/lib/zendesk/client";
import { isZendeskAdmin } from "@/lib/zendesk/permissions";
import { AdminHttpError } from "./errors";

const ROLE_TTL_MS = 10 * 60_000;
const roleCache = new Map<string, { role: string; at: number }>();
/** Só para testes. */
export const __resetRoleCache = () => roleCache.clear();

const WRITES_PER_MINUTE = 30;

/**
 * Regras puras de acesso (sem I/O): conexão de administração + papel admin (+ modo somente leitura nas escritas).
 * O papel recebido já deve estar revalidado.
 */
export function assertAdminAccess(
  conn: Pick<ZendeskConnection, "isAdminConnection" | "adminReadOnly" | "needsReconnect" | "subdomain">,
  role: string | null,
  write: boolean,
) {
  if (!conn.isAdminConnection) {
    throw new AdminHttpError(403, "Esta conexão não é de administração. Marque “Conexão de administração” em Configurações.", "not_admin_connection");
  }
  if (conn.needsReconnect) throw new AdminHttpError(409, "A conexão precisa ser reconectada.", "needs_reconnect");
  if (!isZendeskAdmin({ zendeskRole: role })) {
    throw new AdminHttpError(403, `Seu papel em ${conn.subdomain}.zendesk.com é “${role ?? "desconhecido"}”. A área Admin exige o papel admin.`, "not_admin_role");
  }
  if (write && conn.adminReadOnly) {
    throw new AdminHttpError(403, "Esta instância está em modo somente leitura. Desative em Configurações para editar.", "read_only");
  }
}

/** Papel atual do usuário na Zendesk via /users/me, com cache de 10 min. Persiste a mudança no banco. */
export async function revalidateRole(conn: ZendeskConnection): Promise<string | null> {
  const hit = roleCache.get(conn.id);
  if (hit && Date.now() - hit.at < ROLE_TTL_MS) return hit.role;
  const { user } = await zendeskJson<{ user: { role?: string } }>(conn, "/api/v2/users/me.json");
  const role = user.role ?? "unknown";
  roleCache.set(conn.id, { role, at: Date.now() });
  if (role !== conn.zendeskRole) {
    await prisma.zendeskConnection.update({ where: { id: conn.id }, data: { zendeskRole: role } });
  }
  return role;
}

/** Limite simples por usuário nas escritas (durável: conta o histórico no banco, funciona em serverless). */
export async function assertWriteRate(userId: string, limit = WRITES_PER_MINUTE, now = Date.now()) {
  const n = await prisma.adminChange.count({ where: { userId, createdAt: { gt: new Date(now - 60_000) } } });
  if (n >= limit) throw new AdminHttpError(429, "Muitas alterações em pouco tempo. Aguarde um minuto e tente de novo.", "rate_limited");
}

/**
 * Porta de entrada de toda rota /api/admin/*: posse da conexão, conexão de administração, papel admin
 * (revalidado), modo somente leitura e rate limit das escritas.
 */
export async function requireAdminConnection(userId: string, connectionId: string, opts: { write?: boolean } = {}) {
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId, confirmedAt: { not: null } } });
  if (!conn) throw new AdminHttpError(404, "Conexão não encontrada.", "not_found");
  // Falha cedo, sem chamar a Zendesk, quando nem é conexão de administração (o papel só é conferido após revalidar)
  assertAdminAccess(conn, "admin", false);
  const role = await revalidateRole(conn);
  assertAdminAccess({ ...conn }, role, opts.write === true);
  if (opts.write) await assertWriteRate(userId);
  return { ...conn, zendeskRole: role };
}
