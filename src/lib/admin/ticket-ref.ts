import type { ZendeskConnection } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AdminHttpError } from "./errors";

/** Instância onde está o ticket citado: a informada (do próprio usuário) ou a própria instância administrada. */
export async function ticketConnection(userId: string, target: ZendeskConnection, subdomain?: string): Promise<ZendeskConnection> {
  if (!subdomain || subdomain.toLowerCase() === target.subdomain.toLowerCase()) return target;
  const found = await prisma.zendeskConnection.findFirst({ where: { userId, subdomain: subdomain.toLowerCase(), confirmedAt: { not: null } } });
  if (!found) throw new AdminHttpError(404, `A instância ${subdomain} não está conectada.`);
  if (found.needsReconnect) throw new AdminHttpError(409, `Reconecte ${found.subdomain} para ler o ticket.`);
  return found;
}
