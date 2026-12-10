"use client";

import { useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { LuChevronDown, LuChevronRight, LuUndo2 } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { RESOURCES } from "@/lib/admin/resources";
import type { UndoPlan } from "@/lib/admin/undo";
import { useAdmin } from "./admin-context";
import { ACTION_LABELS, formatWhen } from "./change-labels";
import { ChangeView } from "./change-view";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { DiffView } from "./diff-view";
import { RefreshButton } from "./refresh-button";
import { adminFetch } from "./use-admin";

type Change = {
  id: string; resource: string; resourceLabel: string; resourceId: string | null; action: keyof typeof ACTION_LABELS;
  status: "SUCCESS" | "FAILED"; error: string | null; createdAt: string; author: string; before: unknown; after: unknown;
  undo: { possible: true; warning: string | null } | { possible: false; reason: string };
};

const control =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm md:min-h-10";

/** Data local "AAAA-MM-DD" → instante ISO no início ou fim do dia. */
const dayBound = (day: string, end: boolean) => new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}`).toISOString();

export function HistoryView() {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  const [filters, setFilters] = useState({ resource: "", action: "", from: "", to: "" });
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const q = useInfiniteQuery({
    queryKey: ["admin", connectionId, "changes", filters],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) => {
      const p = new URLSearchParams();
      if (filters.resource) p.set("resource", filters.resource);
      if (filters.action) p.set("action", filters.action);
      if (filters.from) p.set("from", dayBound(filters.from, false));
      if (filters.to) p.set("to", dayBound(filters.to, true));
      if (pageParam) p.set("cursor", pageParam);
      return adminFetch<{ changes: Change[]; nextCursor: string | null }>(connectionId, `changes?${p}`, { signal });
    },
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
  });
  const changes = q.data?.pages.flatMap((p) => p.changes) ?? [];
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }));

  async function undo(c: Change) {
    setPreparing(c.id);
    setError(null);
    try {
      const path = `changes/${c.id}/undo`;
      const { plan, current, target } = await adminFetch<{ plan: UndoPlan; current: unknown; target: unknown }>(connectionId, path);
      if (!plan.ok) {
        setError(plan.reason);
        return;
      }
      setConfirm({
        resource: c.resource,
        title: `Desfazer: ${ACTION_LABELS[c.action].toLowerCase()} em ${c.resourceLabel}`,
        before: current,
        after: target,
        beforeLabel: "Estado atual",
        afterLabel: "Depois de desfazer",
        confirmLabel: "Desfazer",
        warning: plan.warning ?? null,
        destructive: plan.kind === "delete",
        run: async () => {
          try {
            await adminFetch(connectionId, path, { method: "POST" });
          } finally {
            void qc.invalidateQueries({ queryKey: ["admin", connectionId] });
          }
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível preparar o desfazer.");
    } finally {
      setPreparing(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold">Histórico</h1>
        <RefreshButton fetching={q.isFetching} onClick={() => { setError(null); void q.refetch(); }} />
      </div>
      <p className="text-sm text-muted">Alterações feitas por este app em {subdomain}.zendesk.com. Mudanças feitas direto na Zendesk aparecem em Auditoria.</p>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-muted">
          Recurso
          <select className={control} value={filters.resource} onChange={(e) => set({ resource: e.target.value })}>
            <option value="">Todos</option>
            {RESOURCES.filter((r) => r.status === "ready" && !r.readOnly).map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted">
          Ação
          <select className={control} value={filters.action} onChange={(e) => set({ action: e.target.value })}>
            <option value="">Todas</option>
            {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted">
          De
          <input type="date" className={control} value={filters.from} onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          Até
          <input type="date" className={control} value={filters.to} onChange={(e) => set({ to: e.target.value })} />
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}

      {q.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : q.isError ? (
        <ErrorState title="Não foi possível carregar o histórico" description={q.error.message} onReconnect={() => q.refetch()} />
      ) : changes.length === 0 ? (
        <EmptyState title="Nenhuma alteração registrada" />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {changes.map((c) => {
            const expanded = open === c.id;
            return (
              <li key={c.id} className="p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.id)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left text-sm focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
                  >
                    {expanded ? <LuChevronDown aria-hidden className="size-4 shrink-0" /> : <LuChevronRight aria-hidden className="size-4 shrink-0" />}
                    <span className="min-w-0">
                      <b>{ACTION_LABELS[c.action]}</b> em {c.resourceLabel}
                      {c.resourceId && <span className="font-mono text-xs text-muted"> #{c.resourceId}</span>}
                      <span className="block text-xs text-muted">{formatWhen(c.createdAt)} · {c.author}</span>
                    </span>
                  </button>
                  <Badge tone={c.status === "SUCCESS" ? "success" : "danger"}>{c.status === "SUCCESS" ? "Sucesso" : "Falhou"}</Badge>
                  {c.undo.possible && (
                    <Button variant="outline" size="sm" disabled={readOnly || preparing !== null} onClick={() => undo(c)}>
                      <LuUndo2 aria-hidden className="size-4" /> {preparing === c.id ? "Preparando…" : "Desfazer"}
                    </Button>
                  )}
                </div>
                {expanded && (
                  <div className="mt-3 space-y-2">
                    {c.error && <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{c.error}</p>}
                    {!c.undo.possible && c.status === "SUCCESS" && <p className="text-xs text-muted">{c.undo.reason}</p>}
                    {c.status === "SUCCESS" && ["CREATE", "UPDATE", "DELETE"].includes(c.action) ? (
                      <ChangeView resource={c.resource} before={c.before as Record<string, unknown> | null} after={c.after as Record<string, unknown> | null} />
                    ) : (
                      <DiffView before={c.before} after={c.after} />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {q.hasNextPage && (
        <Button variant="outline" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
        </Button>
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
    </div>
  );
}
