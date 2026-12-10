"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuLock, LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { readQueues, type Queue } from "@/lib/admin/queues";
import type { Definitions } from "@/lib/admin/rules/definitions";
import { control } from "./controls";
import { useAdmin } from "./admin-context";
import { adminFetch, useResourceList } from "./use-admin";

/** Estrutura das filas do encaminhamento omnichannel, na ordem de avaliação. Somente leitura. */
export function QueuesView() {
  const { connectionId } = useAdmin();
  const [query, setQuery] = useState("");
  const list = useResourceList(connectionId, "queues", true);
  // só traduz nomes de campos e valores; sem ela, as condições aparecem com os nomes da API
  const defs = useQuery({
    queryKey: ["admin", connectionId, "definitions", "queues"],
    queryFn: ({ signal }) => adminFetch<{ definitions: Definitions }>(connectionId, "definitions/queues", { signal }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const queues = readQueues(list.data?.items ?? [], defs.data?.definitions);
  const q = query.trim().toLowerCase();
  const shown = queues.map((queue, i) => ({ queue, position: i + 1 })).filter(({ queue }) => !q || JSON.stringify(queue).toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">Filas do encaminhamento omnichannel</h1>
        <Button variant="outline" size="sm" disabled={list.isFetching} onClick={() => list.refetch()}>
          <LuRefreshCw aria-hidden className="size-4" /> Atualizar
        </Button>
      </div>
      <p className="flex items-center gap-2 text-sm text-muted">
        <LuLock aria-hidden className="size-4 shrink-0" /> Somente leitura. O ticket entra na primeira fila, de cima para baixo, cujas condições ele cumpre.
      </p>
      {list.isPending ? <Skeleton className="h-64 w-full" /> : list.isError ? (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{list.error.message} As filas personalizadas dependem do plano e do encaminhamento omnichannel ativado.</p>
      ) : queues.length === 0 ? <p className="text-sm text-muted">Nenhuma fila personalizada ativa nesta instância.</p> : (
        <>
          <input className={control} type="search" aria-label="Buscar fila" placeholder="Buscar por nome, grupo ou condição" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shown.length === 0 && <p className="text-sm text-muted">Nenhuma fila encontrada.</p>}
          <ol className="space-y-3">
            {shown.map(({ queue, position }) => <QueueCard key={queue.id} queue={queue} position={position} />)}
          </ol>
        </>
      )}
    </div>
  );
}

function QueueCard({ queue, position }: { queue: Queue; position: number }) {
  return (
    <li className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="font-bold break-words">{position}. {queue.name}</h2>
        {queue.priority !== null && <span className="text-xs text-muted">Prioridade {queue.priority}</span>}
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
