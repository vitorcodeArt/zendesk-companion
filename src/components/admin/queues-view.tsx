"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuArrowDownUp, LuPencil, LuPlus, LuRefreshCw, LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { readQueues, type Queue } from "@/lib/admin/queues";
import { getResource } from "@/lib/admin/resources";
import { changedPayload, toWriteShape } from "@/lib/admin/rules/shape";
import { control } from "./controls";
import { useAdmin } from "./admin-context";
import { AskClaude } from "./ask-claude";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { ReorderList } from "./reorder-list";
import { ResourceDrawer } from "./resource-drawer";
import { adminFetch, useResourceList, type Item } from "./use-admin";
import { useRuleData } from "./use-rules";

type Editor = { mode: "create" | "edit"; title: string; initial: Item };

/** Filas do encaminhamento omnichannel, na ordem de avaliação. Toda escrita passa pela confirmação. */
export function QueuesView() {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const def = getResource("queues")!;
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [reordering, setReordering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useResourceList(connectionId, "queues", true);
  const data = useRuleData(connectionId, "queues");
  const items = list.data?.items ?? [];
  const queues = readQueues(items, data.definitions);
  const byId = (id: string) => items.find((i) => String(i.id) === id)!;
  const path = (id: string) => `resources/queues/${encodeURIComponent(id)}`;

  /** Abre a confirmação; só depois de confirmada a escrita é enviada. */
  const ask = (request: Omit<ConfirmRequest, "run">, run: () => Promise<unknown>) =>
    setConfirm({
      ...request,
      run: async () => {
        try {
          await run();
          setEditor(null);
          setReordering(false);
        } finally {
          // também em falha: a tentativa entra no histórico
          void qc.invalidateQueries({ queryKey: ["admin", connectionId] });
        }
      },
    });

  /** O item completo, no formato de gravação. */
  async function full(id: string): Promise<Item | null> {
    setError(null);
    try {
      return toWriteShape("queues", (await adminFetch<{ item: Item }>(connectionId, path(id))).item);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível abrir a fila.");
      return null;
    }
  }

  async function edit(id: string) {
    const item = await full(id);
    if (item) setEditor({ mode: "edit", title: String(item.name), initial: item });
  }

  async function remove(id: string) {
    const item = await full(id);
    if (!item) return;
    ask(
      { title: `Excluir fila “${String(item.name)}”`, resource: "queues", before: item, after: null, confirmLabel: "Excluir", destructive: true, warning: "Os tickets que entrariam nesta fila passam a seguir as próximas ou a fila padrão." },
      () => adminFetch(connectionId, path(id), { method: "DELETE" }),
    );
  }

  function submit(draft: Item) {
    if (!editor) return;
    const name = String(draft.name);
    if (editor.mode === "create") {
      ask({ title: `Criar fila “${name}”`, resource: "queues", before: null, after: draft, confirmLabel: "Criar" }, () => adminFetch(connectionId, "resources/queues", { method: "POST", body: { payload: draft } }));
      return;
    }
    const payload = changedPayload("queues", editor.initial, draft);
    ask({ title: `Salvar fila “${name}”`, resource: "queues", before: editor.initial, after: draft, confirmLabel: "Salvar" }, () => adminFetch(connectionId, path(String(editor.initial.id)), { method: "PUT", body: { payload } }));
  }

  function saveOrder(ids: string[]) {
    const names = (order: string[]) => order.map((id) => `${String(byId(id).name)} (${id})`);
    ask(
      { title: "Salvar nova ordem das filas", before: names(queues.map((x) => x.id)), after: names(ids), confirmLabel: "Salvar posição", warning: "A ordem muda em qual fila cada ticket novo entra." },
      () => adminFetch(connectionId, "resources/queues/reorder", { method: "POST", body: { ids } }),
    );
  }
  const q = query.trim().toLowerCase();
  const shown = queues.map((queue, i) => ({ queue, position: i + 1 })).filter(({ queue }) => !q || JSON.stringify(queue).toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">Filas do encaminhamento omnichannel</h1>
        <AskClaude resource="queues" name={def.label} />
        <Button variant="ghost" size="sm" aria-label="Atualizar lista" disabled={list.isFetching} onClick={() => list.refetch()}>
          <LuRefreshCw aria-hidden className="size-4" />
        </Button>
        {queues.length > 1 && !reordering && (
          <Button variant="outline" size="sm" disabled={readOnly || list.data?.truncated} onClick={() => setReordering(true)}>
            <LuArrowDownUp aria-hidden className="size-4" /> Reordenar
          </Button>
        )}
        <Button size="sm" disabled={readOnly} onClick={() => setEditor({ mode: "create", title: "Nova fila", initial: structuredClone(def.template) })}>
          <LuPlus aria-hidden className="size-4" /> Nova fila
        </Button>
      </div>
      <p className="text-sm text-muted">O ticket entra na primeira fila, de cima para baixo, cujas condições ele cumpre.</p>
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      {list.isPending ? <Skeleton className="h-64 w-full" /> : list.isError ? (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{list.error.message} As filas personalizadas dependem do plano e do encaminhamento omnichannel ativado.</p>
      ) : queues.length === 0 ? <p className="text-sm text-muted">Nenhuma fila personalizada ativa nesta instância.</p> : reordering ? (
        <ReorderList def={def} items={queues.map((x) => byId(x.id))} onCancel={() => setReordering(false)} onSave={saveOrder} />
      ) : (
        <>
          <input className={control} type="search" aria-label="Buscar fila" placeholder="Buscar por nome, grupo ou condição" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shown.length === 0 && <p className="text-sm text-muted">Nenhuma fila encontrada.</p>}
          <ol className="space-y-3">
            {shown.map(({ queue, position }) => (
              <QueueCard key={queue.id} queue={queue} position={position} disabled={readOnly} onEdit={() => edit(queue.id)} onDelete={() => remove(queue.id)} />
            ))}
          </ol>
        </>
      )}
      {editor && (
        <ResourceDrawer def={def} mode={editor.mode} title={editor.title} initial={editor.initial} canWrite={!readOnly} data={data} onClose={() => setEditor(null)} onSubmit={submit} />
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
    </div>
  );
}

function QueueCard({ queue, position, disabled, onEdit, onDelete }: { queue: Queue; position: number; disabled: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <li className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="font-bold break-words">{position}. {queue.name}</h2>
        {queue.priority !== null && <span className="text-xs text-muted">Prioridade {queue.priority}</span>}
        <span className="ml-auto flex gap-1 self-center">
          <Button variant="ghost" size="sm" aria-label={`Editar ${queue.name}`} onClick={onEdit}><LuPencil aria-hidden className="size-4" /></Button>
          <Button variant="ghost" size="sm" aria-label={`Excluir ${queue.name}`} disabled={disabled} onClick={onDelete}><LuTrash2 aria-hidden className="size-4" /></Button>
        </span>
        {queue.description && <p className="w-full text-sm text-muted break-words">{queue.description}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <Lines title="Todas estas condições" lines={queue.all} />
          <Lines title="Pelo menos uma destas" lines={queue.any} />
          {!queue.all.length && !queue.any.length && <p className="text-sm text-muted">Sem condições.</p>}
        </div>
        <div className="space-y-2">
          {queue.subqueues.length ? (
            queue.subqueues.map((s, i) => (
              <div key={i} className="space-y-1 rounded-lg border border-line p-2">
                <h3 className="text-sm font-semibold">{s.name} · {s.percentage ?? "?"}%</h3>
                <Groups title="Grupos principais" names={s.primary} />
                {s.secondary.length > 0 && <Groups title="Grupos secundários" names={s.secondary} />}
              </div>
            ))
          ) : (
            <>
              <Groups title="Grupos principais" names={queue.primary} />
              {queue.secondary.length > 0 && <Groups title="Grupos secundários (transbordo)" names={queue.secondary} />}
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function Lines({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted">{title}</h3>
      <ul className="space-y-1 text-sm">
        {lines.map((l, i) => <li key={i} className="break-words first-letter:uppercase">{l}</li>)}
      </ul>
    </div>
  );
}

function Groups({ title, names }: { title: string; names: string[] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted">{title}</h3>
      {names.length ? (
        <ul className="flex flex-wrap gap-1">
          {names.map((n, i) => <li key={i} className="rounded-md bg-chip px-2 py-0.5 text-sm break-words">{n}</li>)}
        </ul>
      ) : <p className="text-sm text-muted">Nenhum.</p>}
    </div>
  );
}
