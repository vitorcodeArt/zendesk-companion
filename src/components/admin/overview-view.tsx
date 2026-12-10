"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { LuExternalLink } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdmin } from "./admin-context";
import { BackupsCard } from "./backups-card";
import { ACTION_LABELS, formatWhen } from "./change-labels";
import { RefreshButton } from "./refresh-button";
import { adminFetch } from "./use-admin";

type Split = { active: number | null; inactive: number | null };
type Overview = {
  adminCenterUrl: string;
  counts: { triggers: Split; automations: Split; macros: Split; views: Split; ticketFields: number | null; groups: number | null; agents: number | null };
  features: string[] | null;
  recent: { id: string; resourceLabel: string; resourceId: string | null; action: keyof typeof ACTION_LABELS; status: "SUCCESS" | "FAILED"; createdAt: string; author: string }[];
};

const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR"));

export function OverviewView() {
  const { connectionId, subdomain } = useAdmin();
  const q = useQuery({
    queryKey: ["admin", connectionId, "overview"],
    queryFn: ({ signal }) => adminFetch<Overview>(connectionId, "overview", { signal }),
    staleTime: 60_000,
    retry: false,
  });

  if (q.isPending) return <div className="space-y-3" aria-busy="true"><Skeleton className="h-8 w-48" /><Skeleton className="h-40 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (q.isError) return <ErrorState title="Não foi possível carregar a visão geral" description={q.error.message} onReconnect={() => q.refetch()} />;
  const { counts, features, recent, adminCenterUrl } = q.data;

  const split = (label: string, key: string, v: Split) => ({
    label, key, value: n(v.active), detail: `ativos · ${n(v.inactive)} inativos`,
  });
  const cards = [
    split("Gatilhos", "triggers", counts.triggers),
    split("Automações", "automations", counts.automations),
    split("Macros", "macros", counts.macros),
    split("Visualizações", "views", counts.views),
    { label: "Campos de ticket", key: "ticket-fields", value: n(counts.ticketFields), detail: "no total" },
    { label: "Grupos", key: "groups", value: n(counts.groups), detail: "no total" },
    { label: "Agentes", key: "users", value: n(counts.agents), detail: "agentes e admins" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold">Visão geral</h1>
        <RefreshButton fetching={q.isFetching} onClick={() => q.refetch()} />
        <a href={adminCenterUrl} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "outline", size: "sm" })}>
          Abrir Admin Center <LuExternalLink aria-hidden className="size-4" />
        </a>
      </div>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={`Contagens de ${subdomain}`}>
        {cards.map((c) => (
          <li key={c.key}>
            <Link href={`/admin/${connectionId}/${c.key}`} className="block h-full rounded-xl border border-line bg-surface p-4 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none">
              <p className="text-sm text-muted">{c.label}</p>
              <p className="text-2xl font-bold">{c.value}</p>
              <p className="text-xs text-muted">{c.detail}</p>
            </Link>
          </li>
        ))}
      </ul>

      {features && features.length > 0 && (
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-bold">Recursos ativos na conta</h2>
          <p className="flex flex-wrap gap-1.5">
            {features.map((f) => <span key={f} className="rounded-md bg-chip px-2 py-0.5 text-xs">{f.replaceAll("_", " ")}</span>)}
          </p>
        </Card>
      )}

      <BackupsCard />

      <Card className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Últimas alterações</h2>
          <Link href={`/admin/${connectionId}/history`} className="text-sm font-semibold text-sel-ring underline">Ver histórico</Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma alteração feita por este app ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <b>{ACTION_LABELS[c.action]}</b> em {c.resourceLabel}
                  {c.resourceId && <span className="font-mono text-xs text-muted"> #{c.resourceId}</span>}
                </span>
                <span className="text-xs text-muted">{formatWhen(c.createdAt)} · {c.author}</span>
                {c.status === "FAILED" && <Badge tone="danger">Falhou</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
