import { Suspense } from "react";
import Link from "next/link";
import { LuArrowLeft } from "react-icons/lu";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_RULES } from "@/lib/dashboard/derive";
import { oauthConfigured } from "@/lib/zendesk/oauth";
import { isMcpAllowed } from "@/lib/auth-allowlist";
import { mcpUrl } from "@/lib/mcp/config";
import { McpSection } from "@/components/settings/mcp-section";
import { SettingsClient } from "@/components/settings/settings-client";
import { RulesSection, SettingsCard, ThemeSection, ViewsSection } from "@/components/settings/settings-sections";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/ui/theme-toggle";

async function SettingsContent() {
  const userId = await requireUserId();
  // select explícito: nenhum campo de token chega ao client
  const [connections, settings, user, tokens] = await Promise.all([
    prisma.zendeskConnection.findMany({
      where: { userId, confirmedAt: { not: null } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, subdomain: true, authType: true, needsReconnect: true, zendeskEmail: true, zendeskRole: true,
        isAdminConnection: true, adminReadOnly: true, oauthClientId: true,
        sunshine: { select: { appId: true, keyId: true, appName: true } },
        views: {
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          select: { id: true, zendeskViewId: true, title: true, isDefault: true },
        },
      },
    }),
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    // uma linha por autorização ativa (a rotação do refresh mantém só a última ativa)
    prisma.mcpToken.findMany({
      where: { userId, revokedAt: null, refreshExpiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, lastUsedAt: true, client: { select: { name: true } } },
    }),
  ]);
  const fmt = (d: Date) => d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const rules = settings ?? DEFAULT_RULES;

  return (
    <>
      <SettingsCard title="Conexões" description="Instâncias da Zendesk, método de autenticação e status.">
        <SettingsClient
          connections={connections.map(({ oauthClientId, ...c }) => ({ ...c, ownOAuthClient: Boolean(oauthClientId) }))}
          workConnectionId={settings?.workConnectionId ?? null}
          oauthEnabled={oauthConfigured()}
        />
      </SettingsCard>
      <SettingsCard title="Views" description="Defina quais views alimentam o painel e qual abre por padrão.">
        <ViewsSection
          connections={connections.map((c) => ({
            id: c.id,
            subdomain: c.subdomain,
            views: c.views.map((v) => ({ ...v, title: v.title ?? `View ${v.zendeskViewId}` })),
          }))}
        />
      </SettingsCard>
      <SettingsCard title="Regras de aderência" description="Quando um ticket sem atualização passa a ser atenção ou crítico.">
        <RulesSection initial={{ warnDays: rules.warnDays, criticalDays: rules.criticalDays, businessDays: rules.businessDays }} />
      </SettingsCard>
      <SettingsCard title="Claude (MCP)" description="Conecte o app ao seu Claude (claude.ai) como conector personalizado.">
        <McpSection
          connectorUrl={mcpUrl()}
          allowed={isMcpAllowed(user?.email)}
          authorizations={tokens.map((t) => ({
            id: t.id, clientName: t.client.name, createdAt: fmt(t.createdAt), lastUsedAt: t.lastUsedAt ? fmt(t.lastUsedAt) : null,
          }))}
        />
      </SettingsCard>
      <SettingsCard title="Tema">
        <ThemeSection />
      </SettingsCard>
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center gap-3 border-b border-[#2E2E2E] bg-header px-4 py-3 text-white">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold transition-colors duration-150 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
        >
          <LuArrowLeft aria-hidden className="size-4" /> Painel
        </Link>
        <h1 className="flex-1 text-base font-bold">Configurações</h1>
        <ThemeToggle onDark />
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <SettingsContent />
        </Suspense>
      </main>
    </div>
  );
}
