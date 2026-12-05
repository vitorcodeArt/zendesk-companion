import { attachDatabasePool } from "@vercel/functions";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Runtime usa DATABASE_URL = connection string POOLED do Neon (host "-pooler", PgBouncer).
 * Migrations usam DATABASE_URL_UNPOOLED (ver prisma.config.ts).
 *
 * Serverless / Vercel Fluid compute: o Pool do `pg` é criado uma vez por instância e registrado em
 * `attachDatabasePool`, que o fecha antes da instância ser suspensa (sem conexões vazando).
 * O client fica em `globalThis` também em produção, para reaproveitar o pool entre invocações e
 * no hot reload do dev.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  if (process.env.VERCEL) attachDatabasePool(pool);
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export const prisma = globalForPrisma.prisma ?? createClient();
globalForPrisma.prisma = prisma;
