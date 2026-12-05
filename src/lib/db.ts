import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Runtime usa DATABASE_URL (pooled, ex.: host "-pooler" do Neon).
 *
 * Serverless: o client fica em `globalThis` também em produção, para que invocações que reutilizam
 * a mesma instância (Fluid compute / warm lambda) e o hot reload do dev não abram pools novos.
 * O pool por instância é pequeno e libera conexões ociosas rápido; o pooler do Neon faz o resto.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    }),
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();
globalForPrisma.prisma = prisma;
