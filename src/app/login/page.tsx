import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FaGithub, FaGoogle, FaMicrosoft } from "react-icons/fa6";
import { auth, loginProviders } from "@/lib/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { SubmitButton } from "@/components/ui/submit-button";
import { Skeleton } from "@/components/ui/skeleton";
import { hasConfirmedConnection } from "@/lib/zendesk/connection-service";
import { safeNext } from "@/lib/mcp/next-url";
import { signInWith } from "./actions";

const icons = { google: FaGoogle, github: FaGithub, "microsoft-entra-id": FaMicrosoft } as const;

async function LoginContent({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const session = await auth();
  if (session?.user?.id) {
    if (next) redirect(next);
    redirect((await hasConfirmedConnection(session.user.id)) ? "/" : "/connect");
  }
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h2 className="text-2xl font-bold text-text">Entrar</h2>
        <p className="text-sm text-muted">Use sua conta para acessar o painel.</p>
      </header>
      {loginProviders.length === 0 ? (
        <p role="alert" className="rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
          Nenhum provedor de login configurado. Defina as credenciais de Google, GitHub ou Microsoft no .env.
        </p>
      ) : (
        <div className="space-y-3">
          {loginProviders.map((p) => {
            const Icon = icons[p.id];
            return (
              <form key={p.id} action={signInWith.bind(null, p.id, next ?? undefined)}>
                <SubmitButton size="lg" className="w-full" variant={loginProviders[0].id === p.id ? "primary" : "outline"}>
                  <Icon aria-hidden className="size-4" /> Entrar com {p.label}
                </SubmitButton>
              </form>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <AuthShell>
      <Suspense fallback={<Skeleton className="h-32 w-full" />}>
        <LoginContent searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
