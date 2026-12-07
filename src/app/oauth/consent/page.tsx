import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LuBan, LuCheck, LuShieldCheck } from "react-icons/lu";
import { auth } from "@/lib/auth";
import { isMcpAllowed } from "@/lib/auth-allowlist";
import { prisma } from "@/lib/db";
import { AuthShell } from "@/components/auth/auth-shell";
import { SubmitButton } from "@/components/ui/submit-button";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoNotice } from "@/components/ui/notice";
import { ADMIN_SCOPES, SCOPE_DESCRIPTIONS } from "@/lib/mcp/config";
import { validateAuthorizeRequest } from "@/lib/mcp/authorize";
import { prismaStore } from "@/lib/mcp/store";
import { decideConsent } from "./actions";

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <div role="alert" className="space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-bold text-text"><LuBan aria-hidden className="size-5 text-danger-fg" /> {title}</h2>
      <p className="text-sm text-muted">{text}</p>
    </div>
  );
}

async function ConsentContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);

  if (sp.error === "forbidden") return <Problem title="Acesso não autorizado" text="Este e-mail não está autorizado a conectar o Claude a este app." />;
  if (sp.error) return <Problem title="Pedido inválido" text="Não foi possível validar o pedido de autorização. Volte ao Claude e tente conectar de novo." />;

  const session = await auth();
  if (!session?.user?.id) redirect(`/api/oauth/authorize?${q.toString()}`); // → /login → volta ao fluxo

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true } });
  if (!isMcpAllowed(user?.email)) {
    return <Problem title="Acesso não autorizado" text="Este e-mail não está autorizado a conectar o Claude a este app." />;
  }

  const check = await validateAuthorizeRequest(prismaStore, q);
  if (!check.ok) return <Problem title="Pedido inválido" text={check.description} />;

  const conn = await prisma.zendeskConnection.findFirst({
    where: { userId: session.user.id, confirmedAt: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { subdomain: true },
  });

  const adminConnections = await prisma.zendeskConnection.findMany({
    where: { userId: session.user.id, isAdminConnection: true, zendeskRole: "admin", confirmedAt: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { subdomain: true },
  });
  const isAdminScope = (s: string) => (ADMIN_SCOPES as readonly string[]).includes(s);

  const action = decideConsent.bind(null, q.toString());
  return (
    <form action={action} className="space-y-6">
      <header className="space-y-2">
        <span className="flex size-10 items-center justify-center rounded-lg bg-info-bg text-info-fg">
          <LuShieldCheck aria-hidden className="size-5" />
        </span>
        <h2 className="text-2xl font-bold text-text">Claude quer acessar seus tickets</h2>
        <p className="text-sm text-muted">
          O aplicativo <strong className="text-text">{check.client.name}</strong> pediu permissão para acessar o Zendesk Companion
          como <strong className="text-text">{user?.email}</strong>.
        </p>
      </header>

      <section aria-labelledby="scopes" className="space-y-2">
        <h3 id="scopes" className="text-sm font-semibold text-text">Isto vai permitir:</h3>
        <ul className="space-y-2">
          {check.scopes.filter((s) => !isAdminScope(s)).map((s) => (
            <li key={s} className="flex gap-2 text-sm text-text">
              <LuCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-fg" />
              <span>{SCOPE_DESCRIPTIONS[s]}</span>
            </li>
          ))}
        </ul>
      </section>

      {adminConnections.length > 0 && (
        <fieldset className="space-y-2 rounded-lg border border-line p-3">
          <legend className="px-1 text-sm font-semibold text-text">Administração (opcional)</legend>
          <p className="text-xs text-muted">Instâncias: {adminConnections.map((c) => c.subdomain).join(", ")}. Deixe desmarcado para não dar acesso.</p>
          {ADMIN_SCOPES.map((s) => (
            <label key={s} className="flex min-h-11 gap-3 text-sm text-text">
              <input type="checkbox" name="admin_scope" value={s} className="mt-0.5 size-5 shrink-0 accent-[#4C5FD5]" />
              <span>{SCOPE_DESCRIPTIONS[s]}</span>
            </label>
          ))}
        </fieldset>
      )}

      <p className="rounded-lg border border-line p-3 text-sm text-muted">
        Conexão Zendesk padrão:{" "}
        <strong className="text-text">{conn ? `${conn.subdomain}.zendesk.com` : "nenhuma conectada ainda"}</strong>
      </p>

      <InfoNotice>O Claude <strong>não publica nada</strong> na Zendesk: respostas ficam como rascunho e mudanças de configuração como proposta, até você aprovar no app. Você pode revogar o acesso em Configurações.</InfoNotice>

      <div className="flex gap-3">
        <SubmitButton name="decision" value="deny" variant="outline" size="lg" className="flex-1">Negar</SubmitButton>
        <SubmitButton name="decision" value="allow" size="lg" className="flex-1">Permitir</SubmitButton>
      </div>
    </form>
  );
}

export default function ConsentPage(props: PageProps<"/oauth/consent">) {
  return (
    <AuthShell>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ConsentContent searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
