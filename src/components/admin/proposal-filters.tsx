"use client";

import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { cn } from "@/lib/utils";

export const PROPOSAL_STATUS = {
  PENDING: { label: "Pendente", plural: "Pendentes", tone: "warning", dot: "bg-warning-fg" },
  APPLIED: { label: "Aplicada", plural: "Aceitas", tone: "success", dot: "bg-success-fg" },
  REJECTED: { label: "Rejeitada", plural: "Rejeitadas", tone: "info", dot: "bg-info-fg" },
  FAILED: { label: "Falhou", plural: "Com falha", tone: "danger", dot: "bg-danger-fg" },
} as const;
export type ProposalStatus = keyof typeof PROPOSAL_STATUS;

/** `null` = sem filtro. */
export type Filters = { status: ProposalStatus | null; resource: string | null };
type Filterable = { status: ProposalStatus; resource: string; resourceLabel: string };

export const matches = (p: Filterable, f: Filters) => (!f.status || p.status === f.status) && (!f.resource || p.resource === f.resource);

function Chip({ pressed, count, onClick, children }: { pressed: boolean; count: number; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button" aria-pressed={pressed} onClick={onClick}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none md:min-h-8",
        pressed ? "border-sel-ring bg-sel-bg font-semibold text-text" : "border-line bg-surface text-text hover:bg-chip",
        !pressed && count === 0 && "text-muted",
      )}
    >
      {children}
      <span className={cn("rounded-full px-1.5 text-xs tabular-nums", pressed ? "bg-surface" : "bg-chip", "text-muted")}>{count}</span>
    </button>
  );
}

/** Cada contagem considera o outro filtro, para mostrar o que o clique vai trazer. */
export function ProposalFilters({ proposals, value, onChange }: { proposals: Filterable[]; value: Filters; onChange: (f: Filters) => void }) {
  const byResource = proposals.filter((p) => matches(p, { ...value, status: null }));
  const byStatus = proposals.filter((p) => matches(p, { ...value, resource: null }));
  // só as situações e categorias que existem
  const statuses = (Object.keys(PROPOSAL_STATUS) as ProposalStatus[]).filter((s) => s !== "FAILED" || proposals.some((p) => p.status === s));
  const resources = [...new Map(proposals.map((p) => [p.resource, p.resourceLabel]))].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
      <div role="group" aria-label="Filtrar por situação" className="flex flex-wrap items-center gap-2">
        <span className="w-full text-xs font-bold text-muted uppercase sm:w-20">Situação</span>
        <Chip pressed={!value.status} count={byResource.length} onClick={() => onChange({ ...value, status: null })}>Todas</Chip>
        {statuses.map((s) => (
          <Chip key={s} pressed={value.status === s} count={byResource.filter((p) => p.status === s).length} onClick={() => onChange({ ...value, status: value.status === s ? null : s })}>
            <span aria-hidden className={cn("size-2 rounded-full", PROPOSAL_STATUS[s].dot)} />
            {PROPOSAL_STATUS[s].plural}
          </Chip>
        ))}
      </div>
      <div role="group" aria-label="Filtrar por categoria" className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className="w-full text-xs font-bold text-muted uppercase sm:w-20">Categoria</span>
        <Chip pressed={!value.resource} count={byStatus.length} onClick={() => onChange({ ...value, resource: null })}>Todas</Chip>
        {resources.map(([key, label]) => (
          <Chip key={key} pressed={value.resource === key} count={byStatus.filter((p) => p.resource === key).length} onClick={() => onChange({ ...value, resource: value.resource === key ? null : key })}>
            {label}
          </Chip>
        ))}
        {(value.status || value.resource) && (
          <button type="button" onClick={() => onChange({ status: null, resource: null })} className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-sel-ring underline focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:ml-auto md:min-h-8">
            <LuX aria-hidden className="size-4" /> Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}
