"use client";

import { useEffect, useRef, useState } from "react";
import { LuCircleCheck, LuCircleX, LuLoaderCircle, LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { actionErrors } from "@/lib/admin/rules/validate";
import { ACTION_LABELS } from "./change-labels";
import { Modal } from "./overlay";
import { adminFetch, AdminFetchError, type Item } from "./use-admin";

export type BulkItem = { id: string; resource: string; resourceLabel: string; action: "CREATE" | "UPDATE" | "DELETE"; before: Item | null; after: Item | null; createdAt: string };
export type BulkAction = "apply" | "reject";

/** A Zendesk recusaria: só dá para rejeitar. */
export const isInvalid = (p: BulkItem) => p.after !== null && actionErrors(p.resource, p.after).length > 0;

const nameOf = (p: BulkItem) => String(p.after?.title ?? p.after?.name ?? p.before?.title ?? p.before?.name ?? "(sem nome)");
const WAIT_SECONDS = 15;
const MAX_WAITS = 8;

/** Barra com a seleção e as ações em lote. Vale só para as pendentes que os filtros mostram. */
export function BulkBar({ total, selected, readOnly, onToggleAll, onAction }: {
  total: number; selected: number; readOnly: boolean; onToggleAll: (all: boolean) => void; onAction: (a: BulkAction) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = selected > 0 && selected < total;
  }, [selected, total]);
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-3 shadow-sm">
      <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold md:min-h-9">
        <input ref={box} type="checkbox" className="size-5 accent-[#4C5FD5]" checked={selected === total} onChange={(e) => onToggleAll(e.target.checked)} />
        {selected ? `${selected} de ${total} selecionada${selected > 1 ? "s" : ""}` : `Selecionar todas as pendentes (${total})`}
      </label>
      <Button variant="outline" size="sm" disabled={!selected} onClick={() => onAction("reject")}>Rejeitar selecionadas</Button>
      <Button size="sm" disabled={!selected || readOnly} onClick={() => onAction("apply")}>Aprovar selecionadas</Button>
    </div>
  );
}

type Result = { id: string; error: string | null };

/** Confirma, executa uma proposta por vez (da mais antiga para a mais nova) e mostra o resultado de cada uma. */
export function BulkDialog({ connectionId, subdomain, action, items, onDone, onClose }: {
  connectionId: string; subdomain: string; action: BulkAction; items: BulkItem[]; onDone: () => void; onClose: () => void;
}) {
  const [queue] = useState(() => [...items].filter((p) => action === "reject" || !isInvalid(p)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  const skipped = items.length - queue.length;
  const [phase, setPhase] = useState<"confirm" | "running" | "done">("confirm");
  const [results, setResults] = useState<Result[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [typed, setTyped] = useState("");
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  const deletes = action === "apply" ? queue.filter((p) => p.action === "DELETE").length : 0;
  const verb = action === "apply" ? "Aprovar" : "Rejeitar";
  const count = `${queue.length} proposta${queue.length === 1 ? "" : "s"}`;
  const ok = results.filter((r) => !r.error).length;

  async function send(p: BulkItem): Promise<string | null> {
    for (let waits = 0; ; waits++) {
      try {
        await adminFetch(connectionId, `proposals/${p.id}/${action}`, { method: "POST" });
        return null;
      } catch (e) {
        const limited = e instanceof AdminFetchError && e.code === "rate_limited";
        if (!limited || waits >= MAX_WAITS) return e instanceof Error ? e.message : "Falhou.";
        setWaiting(true);
        for (let s = 0; s < WAIT_SECONDS && !stop.current; s++) await new Promise((r) => setTimeout(r, 1000));
        setWaiting(false);
        if (stop.current) return "Interrompido enquanto aguardava o limite. Continua pendente.";
      }
    }
  }

  async function run() {
    setPhase("running");
    for (const p of queue) {
      if (stop.current) break;
      const error = await send(p);
      setResults((r) => [...r, { id: p.id, error }]);
    }
    setPhase("done");
    onDone();
  }

  return (
    <Modal
      title={phase === "done" ? "Resultado" : `${verb} ${count}`} wide busy={phase === "running"} onClose={onClose}
      footer={
        phase === "confirm" ? (
          <>
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button disabled={!queue.length || (deletes > 0 && typed.trim().toLowerCase() !== subdomain.toLowerCase())} onClick={run}>{verb} {count}</Button>
          </>
        ) : phase === "running" ? (
          <Button variant="outline" disabled={stopping} onClick={() => { stop.current = true; setStopping(true); }}>{stopping ? "Parando…" : "Parar"}</Button>
        ) : (
          <Button onClick={onClose}>Fechar</Button>
        )
      }
    >
      <div className="space-y-3">
        {phase === "confirm" && (
          <p className="text-sm text-muted">
            {action === "apply"
              ? <>As mudanças vão para <b className="text-text">{subdomain}.zendesk.com</b>, uma de cada vez, da proposta mais antiga para a mais nova. Se uma falhar, as outras continuam.</>
              : "As propostas rejeitadas não podem ser reativadas. Nada muda na Zendesk."}
          </p>
        )}
        {skipped > 0 && (
          <p className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
            <LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {skipped === 1 ? "1 proposta ficou de fora porque tem um erro e a Zendesk a recusaria. Ela continua pendente." : `${skipped} propostas ficaram de fora porque têm erros e a Zendesk as recusaria. Elas continuam pendentes.`}
          </p>
        )}
        {phase !== "confirm" && (
          <div role="status" className="space-y-1">
            <p className="text-sm font-semibold">
              {phase === "done"
                ? `${ok} de ${queue.length} ${action === "apply" ? "aplicada" : "rejeitada"}${ok === 1 ? "" : "s"}${results.length < queue.length ? " (interrompido; o resto continua pendente)" : ""}.`
                : waiting ? "Aguardando o limite de alterações por minuto. Continua sozinho; mantenha esta janela aberta." : `${results.length} de ${queue.length}…`}
            </p>
            <progress className="h-2 w-full accent-[#4C5FD5]" max={queue.length} value={results.length} />
          </div>
        )}
        <ul className="divide-y divide-line rounded-xl border border-line">
          {queue.map((p, i) => {
            const result = results.find((r) => r.id === p.id);
            return (
              <li key={p.id} className="flex items-start gap-2 p-3 text-sm">
                {result ? (
                  result.error ? <LuCircleX aria-label="Falhou" className="mt-0.5 size-4 shrink-0 text-danger-fg" /> : <LuCircleCheck aria-label="Concluída" className="mt-0.5 size-4 shrink-0 text-success-fg" />
                ) : phase === "running" && i === results.length ? (
                  <LuLoaderCircle aria-label="Em andamento" className="mt-0.5 size-4 shrink-0 animate-spin" />
                ) : (
                  <span aria-hidden className="mt-0.5 size-4 shrink-0 text-center text-xs text-muted">{i + 1}</span>
                )}
                <span className="min-w-0 break-words">
                  <b className={p.action === "DELETE" ? "text-danger-fg" : undefined}>{ACTION_LABELS[p.action]}</b> em {p.resourceLabel}: {nameOf(p)}
                  {result?.error && <span className="block text-danger-fg">{result.error}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {phase === "confirm" && deletes > 0 && (
          <label className="block space-y-1.5 text-sm">
            <span>Há {deletes} exclusão(ões). Para confirmar, digite o subdomínio <b className="font-mono">{subdomain}</b>:</span>
            <input
              value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-label={`Digite ${subdomain} para confirmar`}
              className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 font-mono text-base focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm"
            />
          </label>
        )}
      </div>
    </Modal>
  );
}
