"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuDownload, LuInbox, LuSparkles, LuTicket, LuListChecks } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  DEFAULT_RULES, counts as computeCounts, filterTitle, isFilter, matchesFilter, matchesSearch, matchesStatus,
  parseStatusParam, sortTickets, statusOptions as computeStatusOptions,
  type Filter, type SortKey,
} from "@/lib/dashboard/derive";
import { importViews } from "@/lib/zendesk/actions";
import { cn } from "@/lib/utils";
import { ClaudePanel } from "./claude-panel";
import { KpiRow } from "./kpi-row";
import { TicketDetail } from "./ticket-detail";
import { TicketList } from "./ticket-list";
import { TopBar } from "./top-bar";
import { useDashboardQuery, useNow } from "./use-dashboard";
import { useTicketDetail } from "./use-ticket-detail";
import { useUrlState } from "./use-url-state";

type MobileTab = "list" | "ticket" | "claude";

export function DashboardApp({ user }: { user: { name: string; email: string } }) {
  const url = useUrlState();
  const qc = useQueryClient();
  const now = useNow();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("score");
  const [tab, setTab] = useState<MobileTab>("list");
  const [drawer, setDrawer] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [importing, startImport] = useTransition();
  const [importError, setImportError] = useState<string | null>(null);

  const { data, isPending, isFetching, isError, refetch, dataUpdatedAt } = useDashboardQuery(url.get("c"), url.get("v"));

  const f = url.get("f");
  const filter: Filter | null = isFilter(f) ? f : null;
  const loading = isPending;
  const all = useMemo(() => data?.tickets ?? [], [data]);
  const rules = data?.rules ?? DEFAULT_RULES;
  const statusParam = url.get("s");
  const selectedStatuses = useMemo(() => parseStatusParam(statusParam), [statusParam]);
  const statusOptions = useMemo(() => computeStatusOptions(all), [all]);
  const counts = useMemo(() => computeCounts(all, now, rules), [all, now, rules]);

  const visible = useMemo(() => {
    const filtered = all.filter(
      (t) =>
        (filter ? matchesFilter(t, filter, now, rules) : true) && matchesStatus(t, selectedStatuses) && matchesSearch(t, search),
    );
    return sortTickets(filtered, sort, now, rules);
  }, [all, filter, search, sort, now, rules, selectedStatuses]);

  const selected = visible.find((t) => t.key === url.get("t")) ?? visible[0] ?? null;

  const selectTicket = (key: string) => {
    url.set({ t: key });
    setTab("ticket");
  };

  // Título da aba: "(2) Companion" quando há SLA estourado.
  const breached = data?.status === "ok" ? counts.breached : 0;
  useEffect(() => {
    document.title = breached > 0 ? `(${breached}) Companion` : "Companion";
  }, [breached]);

  const detailQuery = useTicketDetail(data?.connection?.id ?? null, selected?.id ?? null);

  function runImport() {
    if (!data?.connection) return;
    setImportError(null);
    startImport(async () => {
      try {
        await importViews(data.connection!.id);
        await qc.invalidateQueries({ queryKey: ["dashboard"] });
      } catch {
        setImportError("Não foi possível importar as visualizações da Zendesk.");
      }
    });
  }

  const status = data?.status;
  const connection = data?.connection ?? null;
  const reconnectHref =
    connection?.authType === "OAUTH"
      ? `/api/zendesk/connect?subdomain=${encodeURIComponent(connection.subdomain)}`
      : "/settings";

  // Corpo quando não há lista de tickets para mostrar.
  const blocker = isError ? (
    <ErrorState title="Não foi possível carregar os tickets" description="Verifique sua conexão e tente atualizar." onReconnect={() => refetch()} />
  ) : status === "needs_reconnect" ? (
    <ErrorState
      title={`Reconecte ${connection?.subdomain ?? "a instância"}`}
      description="As credenciais da Zendesk são inválidas ou expiraram."
      reconnectHref={reconnectHref}
    />
  ) : status === "no_connection" ? (
    <EmptyState icon={LuListChecks} title="Nenhuma instância conectada" action={<a href="/connect" className="text-sm font-semibold text-sel-ring underline">Conectar instância</a>} />
  ) : status === "no_views" ? (
    <div className="space-y-2">
      <EmptyState
        icon={LuInbox}
        title="Nenhuma visualização acompanhada"
        description="Importe as visualizações ativas da Zendesk para começar."
        action={
          <Button onClick={runImport} disabled={importing}>
            <LuDownload aria-hidden className="size-4" /> {importing ? "Importando…" : "Importar visualizações"}
          </Button>
        }
      />
      {importError && <p role="alert" className="text-center text-sm text-danger-fg">{importError}</p>}
    </div>
  ) : null;

  const panel = "min-h-0 rounded-xl border border-line bg-surface md:overflow-y-auto";
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-bg max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:h-dvh">
      <TopBar
        user={user}
        connections={data?.connections ?? []}
        connection={connection}
        views={data?.views ?? []}
        view={data?.view ?? null}
        search={search}
        onSearch={setSearch}
        onSelectConnection={(id) => url.set({ c: id, v: null, t: null })}
        onSelectView={(id) => url.set({ v: id, t: null })}
        updatedAt={dataUpdatedAt || null}
        now={now}
        refreshing={isFetching}
        onRefresh={() => refetch()}
      />

      <KpiRow criticalDays={rules.criticalDays} counts={status === "ok" ? counts : null} filter={filter} loading={loading} onChange={(next) => url.set({ f: next, t: null })} />

      {blocker ? (
        <div className="mx-auto w-full max-w-xl p-4">{blocker}</div>
      ) : (
        <main className="flex min-h-0 flex-1 gap-4 px-4 pb-4">
          <section
            inert={expanded}
            aria-label="Lista de tickets"
            className={cn(panel, "w-full flex-none md:w-[360px] xl:w-[400px]", tab === "list" ? "block" : "max-md:hidden")}
          >
            <TicketList
              title={filter ? filterTitle[filter] : filterTitle.all}
              tickets={visible}
              draftCounts={data?.draftCounts}
              loading={loading}
              now={now}
              rules={rules}
              selectedKey={selected?.key ?? null}
              onSelect={(t) => selectTicket(t.key)}
              onPreview={(t) => url.set({ t: t.key })}
              sort={sort}
              onSort={setSort}
              hasFilter={Boolean(filter) || selectedStatuses.length > 0}
              onClearFilter={() => url.set({ f: null, s: null, t: null })}
              statusOptions={statusOptions}
              selectedStatuses={selectedStatuses}
              onStatusChange={(next) => url.set({ s: next.length ? next.join(",") : null, t: null })}
              emptyHint={search ? "Nenhum ticket corresponde à busca." : undefined}
            />
          </section>

          <section
            inert={expanded}
            aria-label="Detalhe do ticket"
            className={cn(panel, "min-w-0 flex-1", tab === "ticket" ? "block" : "max-md:hidden")}
          >
            <TicketDetail
              ticket={selected}
              connectionId={connection?.id ?? null}
              reconnectHref={reconnectHref}
              now={now}
              rules={rules}
              onOpenClaude={() => setDrawer(true)}
            />
          </section>

          {(drawer || expanded) && (
            <div
              aria-hidden
              className={cn("fixed inset-0 z-30 hidden bg-black/40 md:block", !expanded && "xl:hidden")}
              onClick={() => (expanded ? setExpanded(false) : setDrawer(false))}
            />
          )}
          {/* O mesmo elemento muda de tamanho: o que foi digitado não se perde ao ampliar. */}
          <aside
            aria-label="Claude"
            role={expanded ? "dialog" : undefined}
            aria-modal={expanded || undefined}
            onKeyDown={(e) => {
              // eventos de diálogos abertos por cima (portal) não fecham a visão ampliada
              if (expanded && e.key === "Escape" && e.currentTarget.contains(e.target as Node)) setExpanded(false);
            }}
            className={cn(
              panel,
              "flex-col border-line",
              expanded
                ? "fixed inset-2 z-40 flex !overflow-hidden shadow-xl md:inset-6"
                : [
                    tab === "claude" ? "max-md:block max-md:w-full" : "max-md:hidden",
                    drawer ? "md:flex" : "md:hidden",
                    "md:fixed md:inset-y-0 md:right-0 md:z-40 md:w-[420px] md:rounded-none md:shadow-xl",
                    "xl:static xl:z-auto xl:flex xl:w-[380px] xl:flex-none xl:rounded-xl xl:shadow-none",
                  ],
            )}
          >
            <ClaudePanel
              ticket={selected}
              connectionId={connection?.id ?? null}
              detail={detailQuery.data}
              rules={rules}
              now={now}
              expanded={expanded}
              onExpand={setExpanded}
              onClose={() => setDrawer(false)}
            />
          </aside>
        </main>
      )}

      <nav
        aria-label="Navegação do painel"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {([
          ["list", "Tickets", LuInbox],
          ["ticket", "Ticket", LuTicket],
          ["claude", "Claude", LuSparkles],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sel-ring focus-visible:outline-none",
              tab === id ? "text-sel-ring" : "text-muted",
            )}
          >
            <Icon aria-hidden className="size-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
