"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LuCircleCheck, LuExternalLink, LuLock, LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { describeUsage, findFieldUsage, isFieldResource } from "@/lib/admin/fields";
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
import { download } from "./download";
import { JobProgress, ResultSummary, type ResultLine } from "./job-progress";
import { control } from "./controls";
import { Modal } from "./overlay";
import { TagTool, UserImport } from "./people-tools";
import { CopyButton } from "./account-editors";
import { AskClaude } from "./ask-claude";
import { canAskClaude } from "@/lib/admin/ask";
import { placeholderOf } from "@/lib/admin/dynamic-content";
import { ReorderList } from "./reorder-list";
import { ResourceDrawer } from "./resource-drawer";
import { ResourceTable } from "./resource-table";
import { TriggerBoard } from "./trigger-board";
import { useRuleData } from "./use-rules";
import { adminFetch, getByPath, itemTitle, useResourceList, type Item } from "./use-admin";

const BULK_LIMIT = 100;
type Editor = { mode: "create" | "edit"; title: string; initial: Item };

/** Cópia para "Clonar": título "Cópia de …", inativa quando o recurso permite. */
function cloneOf(def: ResourceDef, item: Item): Item {
  const copy: Item = writablePayload(toWriteShape(def.key, item), ["position", "raw_title", "raw_title_in_portal", "raw_description", "default", "system_field_options"]);
  const { category, name } = def.key === "macros" ? splitTitle(String(copy.title ?? "")) : { category: "", name: itemTitle(copy, def.titleKey, def.idKey) };
  copy[def.titleKey] = joinTitle(category, `Cópia de ${name}`);
  // feriados são recriados na cópia, sem os ids da agenda original
  if (Array.isArray(copy.holidays)) copy.holidays = (copy.holidays as Item[]).map((h) => writablePayload(h));
  // opções ganham ids novos na cópia
  if (Array.isArray(copy.custom_field_options)) copy.custom_field_options = (copy.custom_field_options as Item[]).map((o) => ({ name: o.name, value: o.value }));
  if (typeof copy.key === "string") copy.key = `${copy.key}_copia`;
  if (def.active) copy[def.active.key] = def.active.off;
  return copy;
}

export function ResourceView({ resource }: { resource: string }) {
  const def = getResource(resource)!;
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  // usuários: a busca, o filtro e a paginação são feitos pela Zendesk
  const isUsers = resource === "users";
  const [userSearch, setUserSearch] = useState({ query: "", role: "", page: 1 });
  const [userText, setUserText] = useState("");
  const fullList = useResourceList(connectionId, resource, !isUsers);
  const userList = useQuery({
    queryKey: ["admin", connectionId, "users", userSearch],
    enabled: isUsers,
    retry: false,
    queryFn: async () => {
      const q = new URLSearchParams({ query: userSearch.query, page: String(userSearch.page), ...(userSearch.role ? { role: userSearch.role } : {}) });
      const r = await adminFetch<{ users: Item[]; count: number | null; hasMore: boolean }>(connectionId, `users?${q}`);
      return { items: r.users, count: r.count, hasMore: r.hasMore, truncated: false };
    },
  });
  const list = isUsers ? userList : fullList;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [jobs, setJobs] = useState<{ ids: string[]; labels: string[] } | null>(null);
  const [report, setReport] = useState<ResultLine[] | null>(null);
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

  /** Onde o campo é usado (formulários e regras), para avisar antes de desativar ou excluir. */
  async function usageWarning(items: Item[]): Promise<string | undefined> {
    if (!isFieldResource(resource)) return undefined;
    try {
      const [forms, triggers, automations, macros, views] = await Promise.all(
        ["ticket-forms", "triggers", "automations", "macros", "views"].map((r) =>
          qc.fetchQuery({ queryKey: ["admin", connectionId, "list", r], queryFn: () => adminFetch<{ items: Item[]; truncated: boolean }>(connectionId, `resources/${r}`), staleTime: 30_000 }),
        ),
      );
      const sources = { forms: forms.items, triggers: triggers.items, automations: automations.items, macros: macros.items, views: views.items };
      const partial = [forms, triggers, automations, macros, views].some((l) => l.truncated) ? " (verificação parcial: há listas truncadas)" : "";
      const lines = items.flatMap((item) => {
        const usage = findFieldUsage(resource, item, sources);
        return usage.length ? [`“${titleOf(item)}” é usado em ${describeUsage(usage)}`] : [];
      });
      return lines.length ? `${lines.join(". ")}${partial}.` : partial ? `Nenhum uso encontrado${partial}.` : undefined;
    } catch {
      return "Não foi possível verificar onde o campo é usado.";
    }
  }

  async function clone(item: Item) {
    if (item.removable === false || item.system === true) {
      setError("Campos do sistema não podem ser clonados.");
      return;
    }
    const full = await fetchFull(item);
    if (full) setEditor({ mode: "create", title: `Clonar “${titleOf(item)}”`, initial: cloneOf(def, full) });
  }

  const sentences = (before: Item | null, after: Item | null) =>
    summary ? { before: before ? summary(before) : "", after: after ? summary(after) : "" } : undefined;

  async function submit(draft: Item) {
    if (!editor) return;
    const name = titleOf(draft);
    if (editor.mode === "create") {
      ask(
        { title: `Criar “${name}”`, before: null, after: draft, confirmLabel: "Criar", summary: sentences(null, draft) },
        async () => showReport(await adminFetch(connectionId, base, { method: "POST", body: { payload: draft } })),
        `“${name}” criado.`,
      );
      return;
    }
    // só o que mudou (mais o que a Zendesk exige reenviar junto)
    const payload = changedPayload(resource, editor.initial, draft);
    const warnings = resource === "automations" ? validateAutomation(draft).warnings : [];
    if (def.active && getByPath(editor.initial, def.active.key) === def.active.on && getByPath(draft, def.active.key) === def.active.off) {
      const usage = await usageWarning([editor.initial]);
      if (usage) warnings.unshift(usage);
    }
    ask(
      { title: `Salvar “${name}”`, before: editor.initial, after: draft, confirmLabel: "Salvar", summary: sentences(editor.initial, draft), warning: warnings[0] },
      async () => showReport(await adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(editor.initial))}`, { method: "PUT", body: { payload } })),
      `“${name}” atualizado.`,
    );
  }

  /** Membros adicionados/removidos: um resultado por pessoa ou grupo. */
  const showReport = (response: unknown) => {
    const lines = (response as { item?: { membership_report?: { label: string; success: boolean; error?: string }[] } })?.item?.membership_report;
    if (lines?.length) setReport(lines.map((l) => ({ label: l.label, success: l.success, status: l.error })));
  };

  async function toggle(item: Item) {
    const { key, on, off } = def.active!;
    const activating = getByPath(item, key) !== on;
    const value = activating ? on : off;
    const verb = activating ? "Ativar" : "Desativar";
    const warning = activating ? undefined : await usageWarning([item]);
    ask(
      { title: `${verb} “${titleOf(item)}”`, before: item, after: { ...item, [key]: value }, confirmLabel: verb, warning },
      () => adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(item))}`, { method: "PUT", body: { payload: { [key]: value } } }),
      `“${titleOf(item)}” ${activating ? "ativado" : "desativado"}.`,
    );
  }

  async function remove(item: Item) {
    const warning = await usageWarning([item]);
    ask(
      { title: `Excluir “${titleOf(item)}”`, before: item, after: null, confirmLabel: "Excluir", destructive: true, summary: sentences(item, null), warning },
      () => adminFetch(connectionId, `${base}/${encodeURIComponent(idOf(item))}`, { method: "DELETE" }),
      `“${titleOf(item)}” excluído.`,
    );
  }

  async function bulk(op: "activate" | "deactivate" | "delete", items: Item[]) {
    if (items.length > BULK_LIMIT) {
      setError(`Selecione no máximo ${BULK_LIMIT} itens por vez.`);
      return;
    }
    const verb = op === "delete" ? "Excluir" : op === "activate" ? "Ativar" : "Desativar";
    const summary = (value?: unknown) =>
      items.map((i) => ({ id: idOf(i), [def.titleKey]: titleOf(i), ...(def.active ? { [def.active.key]: value ?? getByPath(i, def.active.key) } : {}) }));
    const usage = op === "activate" ? undefined : await usageWarning(items);
    ask(
      {
        title: `${verb} ${items.length} ${items.length === 1 ? "item" : "itens"}`,
        before: summary(),
        after: op === "delete" ? [] : summary(op === "activate" ? def.active!.on : def.active!.off),
        confirmLabel: verb,
        destructive: op === "delete",
        warning: ["Operações em lote não podem ser desfeitas pelo Histórico.", usage].filter(Boolean).join(" "),
      },
      async () => {
        const { job } = await adminFetch<{ job: { id: string } | null }>(connectionId, `${base}/bulk`, { method: "POST", body: { op, ids: items.map(idOf) } });
        if (job) setJobs({ ids: [job.id], labels: items.map(titleOf) });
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
    ...(resource === "dynamic-content" ? [{ key: "_copy", label: "Copiar", render: (i: Item) => <CopyButton text={placeholderOf(i)} label={`Copiar ${placeholderOf(i)}`} /> }] : []),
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
  const exportItems = (sel: Item[]) => download(`${subdomain}-${def.key}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ [def.collection]: sel }, null, 2));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex-1 text-xl font-bold">{def.label}</h1>
        {canAskClaude(resource) && <AskClaude resource={resource} name={def.label} />}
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
      {resource === "tags" && <TagTool onChanged={refresh} />}
      {isUsers && (
        <form className="flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setUserSearch((s) => ({ ...s, query: userText.trim(), page: 1 })); }}>
          <input aria-label="Buscar na Zendesk" placeholder="Nome, e-mail, telefone ou organização" className={`${control} min-w-0 flex-1`} value={userText} onChange={(e) => setUserText(e.target.value)} />
          <select aria-label="Papel" className={`${control} !w-44`} value={userSearch.role} onChange={(e) => setUserSearch((s) => ({ ...s, role: e.target.value, page: 1 }))}>
            <option value="">Todos os papéis</option>
            <option value="end-user">Clientes</option>
            <option value="agent">Agentes</option>
            <option value="admin">Administradores</option>
          </select>
          <Button type="submit" variant="outline">Buscar</Button>
          <UserImport onChanged={refresh} />
        </form>
      )}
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
          def={def} items={def.endpoints.reorder ? ordered : items} canWrite={canWrite} serverSearch={isUsers}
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

      {isUsers && userList.data && (userSearch.page > 1 || userList.data.hasMore) && (
        <nav aria-label="Páginas da busca" className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted">{userList.data.count !== null ? `${userList.data.count} usuários · ` : ""}página {userSearch.page} da Zendesk</span>
          <Button variant="outline" size="sm" disabled={userSearch.page === 1} onClick={() => setUserSearch((s) => ({ ...s, page: s.page - 1 }))}>Anteriores</Button>
          <Button variant="outline" size="sm" disabled={!userList.data.hasMore || userSearch.page >= 100} onClick={() => setUserSearch((s) => ({ ...s, page: s.page + 1 }))}>Próximos</Button>
        </nav>
      )}

      {editor && (
        <ResourceDrawer def={def} mode={editor.mode} title={editor.title} initial={editor.initial} canWrite={canWrite} data={data} onClose={() => setEditor(null)} onSubmit={submit} />
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
      {jobs && <JobProgress connectionId={connectionId} jobIds={jobs.ids} labels={jobs.labels} onFinished={refresh} onClose={() => setJobs(null)} />}
      {report && (
        <Modal title="Resultado dos vínculos" onClose={() => setReport(null)} footer={<Button onClick={() => setReport(null)}>Concluir</Button>}>
          <ResultSummary results={report} />
        </Modal>
      )}
    </div>
  );
}
