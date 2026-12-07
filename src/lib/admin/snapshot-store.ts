import { prisma } from "@/lib/db";
import { AdminHttpError } from "./errors";
import type { SnapshotData } from "./snapshot";

/** Sempre filtrado pela conexão: um id de outra instância não é encontrado. */
export async function loadSnapshot(connectionId: string, id: string): Promise<SnapshotData> {
  const row = await prisma.adminSnapshot.findFirst({ where: { id, connectionId }, select: { data: true } });
  if (!row) throw new AdminHttpError(404, "Backup não encontrado.", "not_found");
  return row.data as unknown as SnapshotData;
}
