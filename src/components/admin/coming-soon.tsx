"use client";

import { LuConstruction, LuExternalLink } from "react-icons/lu";
import { EmptyState } from "@/components/ui/empty-state";
import { getResource } from "@/lib/admin/resources";
import { useAdmin } from "./admin-context";

export function ComingSoon({ resource }: { resource: string }) {
  const { subdomain } = useAdmin();
  const def = getResource(resource)!;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{def.label}</h1>
      <EmptyState
        icon={LuConstruction}
        title="Em breve"
        description="Esta área ainda não foi implementada no Companion."
        action={
          <a href={`https://${subdomain}.zendesk.com${def.adminCenterPath}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sel-ring underline">
            Abrir no Admin Center <LuExternalLink aria-hidden className="size-3.5" />
          </a>
        }
      />
    </div>
  );
}
