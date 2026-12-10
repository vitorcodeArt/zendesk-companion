import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AuditView } from "@/components/admin/audit-view";
import { ComingSoon } from "@/components/admin/coming-soon";
import { QueuesView } from "@/components/admin/queues-view";
import { ResourceView } from "@/components/admin/resource-view";
import { getResource } from "@/lib/admin/resources";
import { Skeleton } from "@/components/ui/skeleton";

async function Content({ params }: { params: PageProps<"/admin/[connectionId]/[resource]">["params"] }) {
  const { connectionId, resource } = await params;
  const def = getResource(resource);
  if (!def) notFound();
  if (resource === "audit") return <AuditView key={connectionId} />;
  if (resource === "queues") return <QueuesView key={connectionId} />;
  // key: trocar de recurso ou instância zera busca, seleção e diálogos
  return def.status === "soon" ? <ComingSoon resource={resource} /> : <ResourceView key={`${connectionId}:${resource}`} resource={resource} />;
}

export default function AdminResourcePage({ params }: PageProps<"/admin/[connectionId]/[resource]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Content params={params} />
    </Suspense>
  );
}
