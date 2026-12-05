import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * A CLI do Prisma (migrate/db push) usa conexão DIRETA (DIRECT_URL): o pooler do Neon (pgbouncer)
 * não suporta bem os locks/advisory locks das migrations. Em dev local, sem DIRECT_URL, cai em DATABASE_URL.
 * O runtime do app NÃO passa por aqui: ele usa DATABASE_URL (pooled) via driver adapter em src/lib/db.ts.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL },
});
