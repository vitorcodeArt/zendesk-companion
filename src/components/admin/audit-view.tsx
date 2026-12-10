"use client";

import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAdmin } from "./admin-context";
import { ACTION_LABELS, formatWhen } from "./change-labels";
import { control } from "./controls";
import { RefreshButton } from "./refresh-button";
import { adminFetch } from "./use-admin";

type Entry = { id: number; created_at: string; actor_name?: string; action?: string; source_type?: string; source_label?: string; change_description?: string };
type Change = { id: string; createdAt: string; author: string; action: keyof typeof ACTION_LABELS; resourceLabel: string; resourceId: string | null; status: "SUCCESS" | "FAILED" };

const SOURCE_TYPES: [string, string][] = [["rule", "Regra"], ["user", "Usuário"], ["ticket", "Ticket"], ["account_setting", "Configuração da conta"], ["apitoken", "Token de API"], ["zendesk/app_market/app", "Aplicativo"]];
const dayBound = (day: string, end: boolean) => new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}`).toISOString();

/** Auditoria da Zendesk ao lado do Histórico deste app. */
export function AuditView() {
  const { connectionId, subdomain } = useAdmin();
  const [f, setF] = useState({ actor: "", source: "", from: "", to: "" });
  const set = (patch: Partial<typeof f>) => setF((s) => ({ ...s, ...patch }));
  const period = () => {
    const p = new URLSearchParams();
    if (f.from) p.set("from", dayBound(f.from, false));
    if (f.to) p.set("to", dayBound(f.to, true));
    return p;
  };
  const actors = useQuery({
    queryKey: ["admin", connectionId, "audit-actors"],
    queryFn: () => adminFetch<{ users: { id: number; name: string }[] }>(connectionId, "users?role=agent&role=admin"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const zendesk = useInfiniteQuery({
    queryKey: ["admin", connectionId, "audit", f],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const p = period();
      if (f.actor) p.set("actor_id", f.actor);
      if (f.source) p.set("source_type", f.source);
      if (pageParam) p.set("cursor", pageParam);
      return adminFetch<{ entries: Entry[]; nextCursor: string | null }>(connectionId, `audit?${p}`);
    },
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
  });
  const ours = useQuery({
    queryKey: ["admin", connectionId, "changes", "audit", f.from, f.to],
    queryFn: () => adminFetch<{ changes: Change[] }>(connectionId, `changes?${period()}`),
    retry: false,
  });
  const entries = zendesk.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold">Auditoria</h1>
        <RefreshButton fetching={zendesk.isFetching || ours.isFetching} onClick={() => { void zendesk.refetch(); void ours.refetch(); }} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-muted">
          Ator
          <select className={control} value={f.actor} onChange={(e) => set({ actor: e.target.value })}>
            <option value="">Todos</option>
            {(actors.data?.users ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted">
          Tipo de origem
          <select className={control} value={f.source} onChange={(e) => set({ source: e.target.value })}>
            <option value="">Todos</option>
            {SOURCE_TYPES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted">De<input type="date" className={control} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="space-y-1 text-xs text-muted">Até<input type="date" className={control} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section aria-label="Log da Zendesk" className="min-w-0 space-y-2">
          <h2 className="text-sm font-bold">Log da Zendesk ({subdomain})</h2>
          {zendesk.isPending ? <p role="status" className="text-sm text-muted">Carregando…</p> : zendesk.isError ? (
            <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{zendesk.error.message} O log de auditoria exige plano Enterprise.</p>
          ) : entries.length === 0 ? <p className="text-sm text-muted">Nenhuma entrada.</p> : (
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
              {entries.map((e) => (
                <li key={e.id} className="p-3 break-words">
                  <b>{e.actor_name ?? "—"}</b> · {e.action} · {e.source_label ?? e.source_type}
                  {e.change_description && <span className="block text-xs whitespace-pre-line">{e.change_description}</span>}
                  <span className="block text-xs text-muted">{formatWhen(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          {zendesk.hasNextPage && <Button variant="outline" size="sm" disabled={zendesk.isFetchingNextPage} onClick={() => zendesk.fetchNextPage()}>Carregar mais</Button>}
        </section>
        <section aria-label="Histórico deste app" className="min-w-0 space-y-2">
          <h2 className="text-sm font-bold">Histórico deste app</h2>
          <p className="text-xs text-muted">Só o período se aplica aqui; ator e tipo de origem filtram apenas o log da Zendesk.</p>
          {ours.isPending ? <p role="status" className="text-sm text-muted">Carregando…</p> : ours.isError ? (
            <p role="alert" className="text-sm text-danger-fg">{ours.error.message}</p>
          ) : ours.data.changes.length === 0 ? <p className="text-sm text-muted">Nenhuma alteração no período.</p> : (
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
              {ours.data.changes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 p-3">
                  <span className="min-w-0 flex-1"><b>{c.author}</b> · {ACTION_LABELS[c.action]} em {c.resourceLabel}{c.resourceId ? ` #${c.resourceId}` : ""}<span className="block text-xs text-muted">{formatWhen(c.createdAt)}</span></span>
                  {c.status === "FAILED" && <Badge tone="danger">Falhou</Badge>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
