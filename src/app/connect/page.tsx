import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { ConfirmStep } from "@/components/auth/confirm-step";
import { ConnectStep } from "@/components/auth/connect-step";
import { Skeleton } from "@/components/ui/skeleton";
import { getPendingConnection } from "@/lib/zendesk/connection-service";
import { oauthConfigured } from "@/lib/zendesk/oauth";

async function ConnectContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  // Passo 2 também é o destino do callback OAuth.
  const pending = await getPendingConnection(session.user.id);
  if (pending) return <ConfirmStep conn={pending} />;

  const { error } = await searchParams;
  return (
    <ConnectStep
      oauthEnabled={oauthConfigured()}
      initialError={error === "oauth" ? "Não foi possível concluir a autorização OAuth. Tente novamente." : undefined}
    />
  );
}

export default function ConnectPage(props: PageProps<"/connect">) {
  return (
    <AuthShell>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ConnectContent searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
