import { Prisma } from "@/generated/prisma/client";
import type { AdminAction, AdminChangeStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|authorization|credential|signing)/i;

/** Substitui, em qualquer profundidade, o valor de chaves que parecem segredo. Nunca vai segredo ao histórico. */
export function redactSecrets<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, SECRET_KEY.test(k) ? "[redacted]" : walk(x)]));
    }
    return v;
  };
  return walk(value) as T;
}

export const hasRedactions = (v: unknown) => JSON.stringify(v ?? null).includes('"[redacted]"');

const json = (v: unknown) => (v === undefined || v === null ? Prisma.JsonNull : (redactSecrets(v) as Prisma.InputJsonValue));

export async function recordChange(args: {
  connectionId: string;
  userId: string;
  resource: string;
  resourceId?: string | null;
  action: AdminAction;
  before?: unknown;
  after?: unknown;
  status: AdminChangeStatus;
  error?: string | null;
}) {
  return prisma.adminChange.create({
    data: {
      connectionId: args.connectionId,
      userId: args.userId,
      resource: args.resource,
      resourceId: args.resourceId ?? null,
      action: args.action,
      before: json(args.before),
      after: json(args.after),
      status: args.status,
      error: args.error?.slice(0, 500) ?? null,
    },
  });
}
