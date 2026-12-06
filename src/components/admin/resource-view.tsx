"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LuCircleCheck, LuExternalLink, LuLock, LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { writablePayload } from "@/lib/admin/payload";
import { getResource, type ResourceDef } from "@/lib/admin/resources";
import { describeRule, ruleSearchText } from "@/lib/admin/rules/describe";
import { joinTitle, splitTitle } from "@/lib/admin/rules/macro";
import { getActions, getConditions, hasConditions } from "@/lib/admin/rules/model";
import { validateAutomation } from "@/lib/admin/rules/validate";
import { changedPayload, toWriteShape } from "@/lib/admin/rules/shape";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { JobProgress } from "./job-progress";
import { ReorderList } from "./reorder-list";
import { ResourceDrawer } from "./resource-drawer";
import { ResourceTable } from "./resource-table";
import { TriggerBoard } from "./trigger-board";
import { useRuleData } from "./use-rules";
import { adminFetch, getByPath, itemTitle, useResourceList, type Item } from "./use-admin";

const BULK_LIMIT = 100;
type Editor = { mode: "create" | "edit"; title: string; initial: Item };

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Cópia para "Clonar": título "Cópia de …", inativa quando o recurso permite. */
function cloneOf(def: ResourceDef, item: Item): Item {
  const copy: Item = writablePayload(toWriteShape(def.key, item), ["position", "raw_title", "raw_title_in_portal", "raw_description", "default", "system_field_options"]);
  const { category, name } = def.key === "macros" ? splitTitle(String(copy.title ?? "")) : { category: "", name: itemTitle(copy, def.titleKey, def.idKey) };
  copy[def.titleKey] = joinTitle(category, `Cópia de ${name}`);
  // feriados são recriados na cópia, sem os ids da agenda original
  if (Array.isArray(copy.holidays)) copy.holidays = (copy.holidays as Item[]).map((h) => writablePayload(h));
  if (typeof copy.key === "string") copy.key = `${copy.key}_copia`;
  if (def.active) copy[def.active.key] = def.active.off;
  return copy;
}

export function ResourceView({ resource }: { resource: string }) {
  const def = getResource(resource)!;
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  const list = useResourceList(connectionId, resource);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = useRuleData(connectionId, resource);
  const { definitions } = data;
  const isRule = data.isRule;
  const summary = useMemo(() => (isRule ? (i: Item) => describeRule(i, resource, definitions) : undefined), [isRule, resource, definitions]);
  const searchText = useMemo(() => (isRule ? (i: Item) => ruleSearchText(i, resource, definitions) : undefined), [isRule, resource, definitions]);

  const canWrite = !readOnly;
  const base = `resources/${resource}`;
  const idOf = (item: Item) => String(getByPath(item, def.idKey) ?? "");
  const titleOf = (item: Item) => itemTitle(item, def.titleKey, def.idKey);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["admin", connectionId] }), [qc, connectionId]);

  /** Abre a confirmação; só depois de confirmada a escrita é enviada. */
  const ask = (request: Omit<ConfirmRequest, "run">, run: () => Promise<unknown>, done: string) => {
    setNotice(null);
    setError(null);
    setConfirm({
      ...request,
      run: async () => {
        try {
          await run();
          setEditor(null);
          setReordering(false);
          setNotice(done);
        } finally {
          // também em falha: a tentativa entra no histórico
          void refresh();
        }
      },
    });
  };

  /** Item completo (com o que a listagem não traz), no formato de gravação. */
  async function fetchFull(item: Item): Promise<Item | null> {
    setError(null);
    if (!def.endpoints.show) return item;
    try {
      const full = (await adminFetch<{ item: Item }>(connectionId, `${base}/${encodeURIComponent(idOf(item))}`)).item;
      return toWriteShape(resource, full);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível abrir o item.");
      return null;
    }
  }

  async function open(item: Item) {
    const full = await fetchFull(item);
    if (full) setEditor({ mode: "edit", title: titleOf(full), initial: full });
  }

  async function clone(item: Item) {
    const full = await fetchFull(item);
    if (full) setEditor({ mode: "create", title: `Clonar “${titleOf(item)}”`, initial: cloneOf(def, full) });
  }

  const sentences = (before: Item | null, after: Item | null) =>
    summary ? { before: before ? summary(before) : "", after: after ? summary(after) : "" } : undefined;

  function submit(draft: Item) {
    if (!editor) return;
    const name = titleOf(draft);
    if (editor.mode === "create") {
      ask(
        { title: `Criar “${name}”`, before: null, after: draft, confirmLabel: "Criar", summary: sentences(null, draft) },
        () => adminFetch(connectionId, base, { method: "POST", body: { payload: draft } }),
        `“${name}” criado.`,
      );
      return;
    }
    // só o que mudou (mais o que a Zendesk exige reenviar junto)
    const payload = changedPayload(resource, editor.initial, draft);
    const warnings = resource === "automations" ? validateAutomation(draft).warnings : [];
    ask(
      { title: `Salvar “${name}”`, before: editor.initial, after: draft, confirmLabel: "Salvar", summary: sentences(editor.initial, draft), warning: warnings[0] },
      () => adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(editor.initial))}`, { method: "PUT", body: { payload } }),
      `“${name}” atualizado.`,
    );
  }

  function toggle(item: Item) {
    const { key, on, off } = def.active!;
    const activating = getByPath(item, key) !== on;
    const value = activating ? on : off;
    const verb = activating ? "Ativar" : "Desativar";
    ask(
      { title: `${verb} “${titleOf(item)}”`, before: item, after: { ...item, [key]: value }, confirmLabel: verb },
      () => adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(item))}`, { method: "PUT", body: { payload: { [key]: value } } }),
      `“${titleOf(item)}” ${activating ? "ativado" : "desativado"}.`,
    );
  }

  function remove(item: Item) {
    ask(
      { title: `Excluir “${titleOf(item)}”`, before: item, after: null, confirmLabel: "Excluir", destructive: true, summary: sentences(item, null) },
      () => adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(item))}`, { method: "DELETE" }),
      `“${titleOf(item)}” excluído.`,
    );
  }

  function bulk(op: "activate" | "deactivate" | "delete", items: Item[]) {
    if (items.length > BULK_LIMIT) {
      setError(`Selecione no máximo ${BULK_LIMIT} itens por vez.`);
      return;
    }
    const verb = op === "delete" ? "Excluir" : op === "activate" ? "Ativar" : "Desativar";
    const summary = (value?: unknown) =>
      items.map((i) => ({ id: idOf(i), [def.titleKey]: titleOf(i), ...(def.active ? { [def.active.key]: value ?? getByPath(i, def.active.key) } : {}) }));
    ask(
      {
        title: `${verb} ${items.length} ${items.length === 1 ? "item" : "itens"}`,
        before: summary(),
        after: op === "delete" ? [] : summary(op === "activate" ? def.active!.on : def.active!.off),
        confirmLabel: verb,
        destructive: op === "delete",
        warning: "Operações em lote não podem ser desfeitas pelo Histórico.",
      },
      async () => {
        const { job } = await adminFetch<{ job: { id: string } | null }>(connectionId, `${base}/bulk`, { method: "POST", body: { op, ids: items.map(idOf) } });
        if (job) setJobId(job.id);
      },
      "Operação em lote enviada.",
    );
  }

  const items = list.data?.items ?? [];
  const ordered = [...items].sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));

  function saveOrder(ids: string[]) {
    const byId = new Map(items.map((i) => [idOf(i), i]));
    const names = (order: string[]) => order.map((id) => `${titleOf(byId.get(id)!)} (${id})`);
    ask(
      { title: "Salvar nova ordem", before: names(ordered.map(idOf).filter((id) => ids.includes(id))), after: names(ids), confirmLabel: "Salvar posição" },
      () => adminFetch(connectionId, `${base}/reorder`, { method: "POST", body: { ids } }),
      "Ordem atualizada.",
    );
  }

  // Categorias de gatilhos: quando a conta usa, a lista vira um quadro agrupado
  const useBoard = resource === "triggers" && data.categories.length > 0;

  function category(action: Parameters<React.ComponentProps<typeof TriggerBoard>["onCategory"]>[0]) {
    const path = "resources/trigger-categories";
    if (action.type === "create") {
      const payload = { name: action.name, position: data.categories.length };
      ask({ title: `Criar categoria “${action.name}”`, before: null, after: payload, confirmLabel: "Criar" }, () => adminFetch(connectionId, path, { method: "POST", body: { payload } }), "Categoria criada.");
      return;
    }
    const current = action.category;
    const url = `${path}/${encodeURIComponent(String(current.id))}`;
    if (action.type === "rename") {
      ask({ title: "Renomear categoria", before: current, after: { ...current, name: action.name }, confirmLabel: "Salvar" }, () => adminFetch(connectionId, url, { method: "PUT", body: { payload: { name: action.name } } }), "Categoria renomeada.");
    } else {
      ask({ title: `Excluir categoria “${String(current.name)}”`, before: current, after: null, confirmLabel: "Excluir", destructive: true }, () => adminFetch(connectionId, url, { method: "DELETE" }), "Categoria excluída.");
    }
  }

  const [boardVersion, setBoardVersion] = useState(0);
  const saveLayout: React.ComponentProps<typeof TriggerBoard>["onSaveLayout"] = (layout, before, after) => {
    const names = (cols: typeof before) => cols.map((c) => ({ categoria: c.name, gatilhos: c.triggers.map((t) => `${titleOf(t)} (${idOf(t)})`) }));
    ask(
      { title: "Salvar organização dos gatilhos", before: names(before), after: names(after), confirmLabel: "Salvar posição" },
      async () => {
        await adminFetch(connectionId, "trigger-layout", { method: "POST", body: layout });
        setBoardVersion((v) => v + 1);
      },
      "Organização atualizada.",
    );
  };

  // contagem de tickets das visualizações ativas (a Zendesk aceita 20 por chamada e limita as chamadas)
  const viewIds = resource === "views" ? items.filter((i) => i.active !== false).slice(0, 60).map(idOf) : [];
  const counts = useQuery({
    queryKey: ["admin", connectionId, "view-counts", viewIds.join(",")],
    enabled: viewIds.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const out = new Map<string, string>();
      for (let i = 0; i < viewIds.length; i += 20) {
        const r = await adminFetch<{ counts: { view_id: number; value: number | null; pretty?: string }[] }>(connectionId, `views/counts?ids=${viewIds.slice(i, i + 20).join(",")}`);
        for (const c of r.counts) out.set(String(c.view_id), c.value === null ? "calculando" : (c.pretty ?? String(c.value)));
      }
      return out;
    },
  });

  const extraColumns = [
    ...(isRule && hasConditions(resource)
      ? [{ key: "_cond", label: "Condições", render: (i: Item) => { const c = getConditions(i, resource); return c.all.length + c.any.length; } }]
      : []),
    ...(resource === "automations" || resource === "macros" ? [{ key: "_act", label: "Ações", render: (i: Item) => getActions(i).length }] : []),
    ...(resource === "views" ? [{ key: "_count", label: "Tickets", render: (i: Item) => counts.data?.get(idOf(i)) ?? (counts.isFetching ? "…" : "—") }] : []),
  ];
  const extraFilters = resource === "macros"
    ? [{
        key: "_category", label: "Categoria",
        options: [...new Set(items.map((i) => splitTitle(String(i.title ?? "")).category).filter(Boolean))].sort().map((c) => ({ value: c, label: c })),
        get: (i: Item) => splitTitle(String(i.title ?? "")).category,
      }].filter((f) => f.options.length)
    : [];

  const newItem = () => setEditor({ mode: "create", title: `Novo em ${def.label.toLowerCase()}`, initial: structuredClone(def.template) });
  const exportItems = (sel: Item[]) => download(`${subdomain}-${def.key}-${new Date().toISOString().slice(0, 10)}.json`, { [def.collection]: sel });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex-1 text-xl font-bold">{def.label}</h1>
        <Button variant="ghost" size="sm" aria-label="Atualizar lista" disabled={list.isFetching} onClick={() => list.refetch()}>
          <LuRefreshCw aria-hidden className={cn("size-4", list.isFetching && "animate-spin")} />
        </Button>
        <a
          href={`https://${subdomain}.zendesk.com${def.adminCenterPath}`} target="_blank" rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-sel-ring underline md:min-h-9"
        >
          Ver no Admin Center <LuExternalLink aria-hidden className="size-3.5" />
        </a>
      </div>

      {def.readOnly && <p className="flex items-center gap-2 text-sm text-muted"><LuLock aria-hidden className="size-4" /> Somente leitura.</p>}
      {def.hint && <p className="text-sm text-muted">{def.hint}</p>}
      {notice && <p role="status" className="flex items-center gap-2 rounded-lg bg-success-bg p-3 text-sm text-success-fg"><LuCircleCheck aria-hidden className="size-4" /> {notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      {list.data?.truncated && (
        <p role="status" className="rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">A lista foi truncada: nem todos os itens aparecem, e a reordenação fica desativada.</p>
      )}

      {list.isPending || data.categoriesPending ? (
        <div className="space-y-2" aria-busy="true"><Skeleton className="h-11 w-full" /><Skeleton className="h-64 w-full" /></div>
      ) : list.isError ? (
        <ErrorState title={`Não foi possível carregar ${def.label.toLowerCase()}`} description={list.error.message} onReconnect={() => list.refetch()} />
      ) : useBoard ? (
        <TriggerBoard
          key={boardVersion} categories={data.categories} triggers={items} definitions={definitions} canWrite={canWrite} truncated={list.data.truncated}
          onNew={newItem} onOpen={open} onClone={clone} onToggle={toggle} onDelete={remove} onBulk={bulk} onExport={exportItems}
          onSaveLayout={saveLayout} onCategory={category}
        />
      ) : reordering ? (
        <ReorderList def={def} items={def.endpoints.reorder?.activeOnly ? ordered.filter((i) => i.active !== false) : ordered} onCancel={() => setReordering(false)} onSave={saveOrder} />
      ) : (
        <ResourceTable
          def={def} items={def.endpoints.reorder ? ordered : items} canWrite={canWrite}
          summary={summary} searchText={searchText} extraColumns={extraColumns} extraFilters={extraFilters}
          onOpen={open}
          onNew={newItem}
          onClone={clone}
          onToggle={toggle}
          onDelete={remove}
          onBulk={bulk}
          onExport={exportItems}
          onReorder={() => {
            if (list.data?.truncated) setError("Não é possível reordenar com a lista truncada.");
            else setReordering(true);
          }}
        />
      )}

      {editor && (
        <ResourceDrawer def={def} mode={editor.mode} title={editor.title} initial={editor.initial} canWrite={canWrite} data={data} onClose={() => setEditor(null)} onSubmit={submit} />
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
      {jobId && <JobProgress connectionId={connectionId} jobId={jobId} onFinished={refresh} onClose={() => setJobId(null)} />}
    </div>
  );
}
