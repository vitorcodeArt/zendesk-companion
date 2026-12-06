import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { LuShieldAlert } from "react-icons/lu";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireAdminConnection } from "@/lib/admin/access";
import { toAdminError } from "@/lib/admin/errors";
import { AdminShell } from "@/components/admin/admin-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

/** Porta da área Admin: posse, conexão de administração e papel admin (revalidado). As APIs repetem a checagem. */
async function Gate({ params, children }: { params: Promise<{ connectionId: string }>; children: ReactNode }) {
  const { connectionId } = await params;
  const userId = await requireUserId();
  let conn;
  try {
    conn = await requireAdminConnection(userId, connectionId);
  } catch (err) {
    return (
      <main className="mx-auto max-w-xl p-4 pt-12">
        <EmptyState
          icon={LuShieldAlert}
          title="Acesso negado à administração"
          description={toAdminError(err).message}
          action={
            <span className="flex gap-4 text-sm font-semibold text-sel-ring underline">
              <Link href="/">Voltar ao painel</Link>
              <Link href="/settings">Configurações</Link>
            </span>
          }
        />
      </main>
    );
  }
  const instances = await prisma.zendeskConnection.findMany({
    where: { userId, confirmedAt: { not: null }, isAdminConnection: true, zendeskRole: "admin" },
    orderBy: { createdAt: "asc" },
    select: { id: true, subdomain: true },
  });
  return (
    <AdminShell instance={{ connectionId: conn.id, subdomain: conn.subdomain, readOnly: conn.adminReadOnly, zendeskUserId: conn.zendeskUserId }} instances={instances}>
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ params, children }: LayoutProps<"/admin/[connectionId]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg p-4"><Skeleton className="h-64 w-full" /></div>}>
      <Gate params={params}>{children}</Gate>
    </Suspense>
  );
}
