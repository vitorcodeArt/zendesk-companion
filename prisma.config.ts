import { config } from "dotenv";

// Mesma ordem do Next: .env.local (ex.: gerado por `neon env pull`) tem prioridade sobre .env.
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { defineConfig } from "prisma/config";

/**
 * A CLI do Prisma (migrate/db push) usa conexão DIRETA (DATABASE_URL_UNPOOLED, nome que o Neon CLI e a integração da Vercel já criam): o pooler do Neon (pgbouncer)
 * não suporta bem os locks/advisory locks das migrations. Em dev local, sem ela, cai em DATABASE_URL.
 * O runtime do app NÃO passa por aqui: ele usa DATABASE_URL (pooled) via driver adapter em src/lib/db.ts.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL },
});
