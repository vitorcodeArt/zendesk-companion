"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { actionErrors } from "@/lib/admin/rules/validate";
import { useAdmin } from "./admin-context";
import { ACTION_LABELS, formatWhen } from "./change-labels";
import { ChangeView } from "./change-view";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { BulkBar, BulkDialog, type BulkAction, type BulkItem } from "./proposal-bulk";
import { RefreshButton } from "./refresh-button";
import { PROPOSAL_STATUS, ProposalFilters, matches, type Filters, type ProposalStatus } from "./proposal-filters";
import { RuleTestButton, canTestRule } from "./rule-test";
import { adminFetch, type Item } from "./use-admin";

type Proposal = {
  id: string; resource: string; resourceLabel: string; resourceId: string | null; action: "CREATE" | "UPDATE" | "DELETE";
  before: Item | null; after: Item | null; reason: string; ticketId: string | null; ticketSubdomain: string | null; status: ProposalStatus; error: string | null; createdAt: string;
};

export function ProposalsView() {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({ status: null, resource: null });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<{ action: BulkAction; items: BulkItem[] } | null>(null);
  const q = useQuery({
    queryKey: ["admin", connectionId, "proposals"],
    queryFn: () => adminFetch<{ proposals: Proposal[] }>(connectionId, "proposals"),
    retry: false,
  });
  const proposals = q.data?.proposals ?? [];
  const shown = proposals.filter((p) => matches(p, filters));
  const pending = shown.filter((p) => p.status === "PENDING");
  // o que os filtros escondem não entra no lote, mesmo que tenha sido marcado antes
  const chosen = pending.filter((p) => selected.has(p.id));
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", connectionId] });

  async function apply(p: Proposal) {
    setBusy(p.id);
    setError(null);
    try {
      const { stale } = await adminFetch<{ stale: boolean }>(connectionId, `proposals/${p.id}`);
      if (stale) {
        setError("O item mudou na Zendesk depois desta proposta. Rejeite-a e peça uma nova ao Claude.");
        return;
      }
      setConfirm({
        title: `Aplicar proposta: ${ACTION_LABELS[p.action].toLowerCase()} em ${p.resourceLabel}`,
        before: p.before,
        after: p.after,
        resource: p.resource,
        beforeLabel: "Atual",
        afterLabel: "Proposto",
        confirmLabel: "Aplicar",
        destructive: p.action === "DELETE",
        warning: `Proposta do Claude. Motivo informado: ${p.reason}`,
        run: async () => {
          try {
            await adminFetch(connectionId, `proposals/${p.id}/apply`, { method: "POST" });
          } finally {
            void refresh();
          }
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível preparar a aplicação.");
    } finally {
      setBusy(null);
    }
  }

  async function reject(p: Proposal) {
    setBusy(p.id);
    setError(null);
    try {
      await adminFetch(connectionId, `proposals/${p.id}/reject`, { method: "POST" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível rejeitar.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold">Propostas do Claude</h1>
        <RefreshButton fetching={q.isFetching} onClick={() => { setError(null); void q.refetch(); }} />
      </div>
      <p className="text-sm text-muted">O Claude só propõe. Nada muda em {subdomain}.zendesk.com até você clicar em Aplicar e confirmar.</p>
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      {q.isPending ? <Skeleton className="h-64 w-full" /> : q.isError ? (
        <ErrorState title="Não foi possível carregar as propostas" description={q.error.message} onReconnect={() => q.refetch()} />
      ) : proposals.length === 0 ? (
        <EmptyState title="Nenhuma proposta ainda" />
      ) : (
        <>
        <ProposalFilters proposals={proposals} value={filters} onChange={setFilters} />
        {shown.length === 0 && <EmptyState title="Nenhuma proposta com esses filtros" />}
        {pending.length > 0 && (
          <BulkBar
            total={pending.length} selected={chosen.length} readOnly={readOnly}
            onToggleAll={(all) => setSelected(new Set(all ? pending.map((p) => p.id) : []))}
            onAction={(action) => setBulk({ action, items: chosen })}
          />
        )}
        <ul className="space-y-3">
          {shown.map((p) => (
            <li key={p.id} aria-label={`Proposta: ${ACTION_LABELS[p.action]} em ${p.resourceLabel}`} className="space-y-2 rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                {p.status === "PENDING" && (
                  <input
                    type="checkbox" className="size-5 shrink-0 cursor-pointer accent-[#4C5FD5]" checked={selected.has(p.id)}
                    aria-label={`Selecionar proposta: ${ACTION_LABELS[p.action]} em ${p.resourceLabel}`}
                    onChange={(e) => toggle(p.id, e.target.checked)}
                  />
                )}
                <h2 className="min-w-0 flex-1 text-sm">
                  <b>{ACTION_LABELS[p.action]}</b> em {p.resourceLabel}
                  {p.resourceId && <span className="font-mono text-xs text-muted"> #{p.resourceId}</span>}
                  <span className="block text-xs text-muted">{formatWhen(p.createdAt)}</span>
                </h2>
                <Badge tone={PROPOSAL_STATUS[p.status].tone}>{PROPOSAL_STATUS[p.status].label}</Badge>
              </div>
              {/* texto escrito pelo modelo: exibido como texto puro */}
              <p className="text-sm break-words whitespace-pre-line">{p.reason}</p>
              {p.ticketId && (
                <p className="text-sm">
                  <a href={`https://${p.ticketSubdomain ?? subdomain}.zendesk.com/agent/tickets/${p.ticketId}`} target="_blank" rel="noreferrer" className="font-semibold text-sel-ring underline">Ticket #{p.ticketId}{p.ticketSubdomain && p.ticketSubdomain !== subdomain ? ` (${p.ticketSubdomain})` : ""}</a>
                </p>
              )}
              {p.error && <p className="text-sm text-danger-fg">{p.error}</p>}
              <details open={p.status === "PENDING"}>
                <summary className="min-h-9 cursor-pointer text-sm font-semibold">{p.action === "CREATE" ? "O que será criado" : p.action === "DELETE" ? "O que será excluído" : "O que muda"}</summary>
                <ChangeView resource={p.resource} before={p.before} after={p.after} beforeLabel="Atual" afterLabel="Proposto" />
              </details>
              {p.status === "PENDING" && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {p.after && canTestRule(p.resource) && <span className="mr-auto"><RuleTestButton resource={p.resource} item={p.after} /></span>}
                  <Button variant="outline" disabled={busy !== null} onClick={() => reject(p)}>Rejeitar</Button>
                  <Button disabled={busy !== null || readOnly || (p.after !== null && actionErrors(p.resource, p.after).length > 0)} onClick={() => apply(p)}>Aplicar</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        </>
      )}
      {bulk && (
        <BulkDialog
          connectionId={connectionId} subdomain={subdomain} action={bulk.action} items={bulk.items}
          onDone={() => { setSelected(new Set()); void refresh(); }} onClose={() => setBulk(null)}
        />
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
    </div>
  );
}
