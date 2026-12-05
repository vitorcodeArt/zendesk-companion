"use client";

import { useRef, type KeyboardEvent } from "react";
import { LuInbox } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdherenceRules, SortKey } from "@/lib/dashboard/derive";
import type { NormalizedTicket } from "@/lib/dashboard/types";
import { StatusFilter } from "./status-filter";
import { TicketItem } from "./ticket-item";
import type { StatusOption } from "@/lib/dashboard/derive";

const sorts: { key: SortKey; label: string }[] = [
  { key: "score", label: "prioridade" },
  { key: "sla", label: "SLA mais próximo" },
  { key: "stale", label: "dias sem atualizar" },
];

export function TicketList({
  title,
  tickets,
  loading,
  now,
  rules,
  selectedKey,
  onSelect,
  onPreview,
  sort,
  onSort,
  hasFilter,
  onClearFilter,
  emptyHint,
  statusOptions,
  selectedStatuses,
  onStatusChange,
  draftCounts,
}: {
  title: string;
  tickets: NormalizedTicket[];
  /** Rascunhos pendentes por id de ticket. */
  draftCounts?: Record<string, number>;
  loading: boolean;
  now: number;
  rules: AdherenceRules;
  selectedKey: string | null;
  /** Clique ou Enter: seleciona e abre o ticket (no mobile, vai para a aba Ticket). */
  onSelect: (t: NormalizedTicket) => void;
  /** ↑/↓: só muda a seleção. */
  onPreview: (t: NormalizedTicket) => void;
  sort: SortKey;
  onSort: (k: SortKey) => void;
  hasFilter: boolean;
  onClearFilter: () => void;
  emptyHint?: string;
  statusOptions: StatusOption[];
  selectedStatuses: string[];
  onStatusChange: (next: string[]) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);

  function onKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const active = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
    const idx = tickets.findIndex((t) => t.key === active?.dataset.key);
    if (idx < 0) return;
    e.preventDefault();
    const next =
      e.key === "Home" ? 0
      : e.key === "End" ? tickets.length - 1
      : Math.min(tickets.length - 1, Math.max(0, idx + (e.key === "ArrowDown" ? 1 : -1)));
    const target = tickets[next];
    onPreview(target);
    // o foco acompanha a seleção
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(target.key)}"]`)?.focus(),
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-text">{title}</h2>
          {hasFilter && (
            <Button variant="ghost" size="sm" onClick={onClearFilter}>Limpar filtro</Button>
          )}
        </div>
        <p className="text-xs text-muted" aria-live="polite" aria-atomic="true">
          {loading ? (
            "Carregando…"
          ) : (
            <>
              {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"} · ordenado por{" "}
              <label className="relative inline-block">
                <select
                  value={sort}
                  onChange={(e) => onSort(e.target.value as SortKey)}
                  className="cursor-pointer appearance-none rounded bg-transparent text-xs text-muted underline decoration-dotted underline-offset-2 transition-colors duration-150 hover:text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
                  aria-label="Ordenar tickets por"
                >
                  {sorts.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </label>
            </>
          )}
        </p>
      </div>

      {!loading && (
        <StatusFilter options={statusOptions} selected={selectedStatuses} onChange={onStatusChange} />
      )}

      {loading ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="space-y-2 rounded-lg p-3">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={LuInbox}
          title="Nenhum ticket aqui"
          description={emptyHint ?? "Nada por aqui no momento."}
          action={hasFilter ? <Button variant="outline" onClick={onClearFilter}>Limpar filtro</Button> : undefined}
        />
      ) : (
        <ul ref={listRef} onKeyDown={onKeyDown} aria-label="Tickets" className="flex flex-col gap-1.5">
          {tickets.map((t) => (
            <li key={t.key}>
              <TicketItem ticket={t} now={now} rules={rules} selected={t.key === selectedKey} drafts={draftCounts?.[String(t.id)] ?? 0} onSelect={() => onSelect(t)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
