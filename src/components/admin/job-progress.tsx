"use client";

import { useQueries } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { LuCircleCheck, LuCircleX } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { getJob } from "./use-admin";
import { Modal } from "./overlay";

const DONE = new Set(["completed", "failed", "killed"]);

export type ResultLine = { label: string; success: boolean; status?: string };

/** Resumo de um lote: totais e o resultado item a item (falhas primeiro). */
export function ResultSummary({ results }: { results: ResultLine[] }) {
  const failed = results.filter((r) => !r.success).length;
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold" role="status">{results.length - failed} com sucesso · {failed} com falha</p>
      <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line text-xs" aria-label="Resultado por item">
        {[...results].sort((a, b) => Number(a.success) - Number(b.success)).map((r, i) => (
          <li key={i} className="flex items-start gap-2 px-3 py-1.5">
            {r.success ? <LuCircleCheck aria-label="Sucesso" className="mt-0.5 size-3.5 shrink-0 text-success-fg" /> : <LuCircleX aria-label="Falha" className="mt-0.5 size-3.5 shrink-0 text-danger-fg" />}
            <span className="min-w-0 break-words"><b>{r.label}</b>{r.status ? ` — ${r.status}` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Acompanha os job_status da Zendesk (polling em /api/v2/job_statuses/{id}), mostra o progresso e o resumo.
 * `labels` dá nome a cada item, na ordem em que foi enviado.
 */
export function JobProgress({
  connectionId, jobIds, labels, itemName = "Item", onFinished, onClose,
}: { connectionId: string; jobIds: string[]; labels?: string[]; itemName?: string; onFinished: () => void; onClose: () => void }) {
  const queries = useQueries({
    queries: jobIds.map((jobId) => ({
      queryKey: ["admin-job", connectionId, jobId],
      queryFn: () => getJob(connectionId, jobId),
      refetchInterval: (query: { state: { data?: { job: { status: string } } } }) => (query.state.data && DONE.has(query.state.data.job.status) ? false : 1500),
      retry: 2,
    })),
  });
  const jobs = queries.map((q) => q.data?.job);
  const done = queries.every((q) => q.isError || (q.data && DONE.has(q.data.job.status)));
  const total = jobs.reduce((n, j) => n + (j?.total ?? 0), 0);
  const progress = jobs.reduce((n, j) => n + (j?.progress ?? 0), 0);
  const pct = done ? 100 : total ? Math.min(99, Math.round((progress / total) * 100)) : 0;
  const problems = jobs.filter((j) => j && (j.status === "failed" || j.status === "killed"));
  let index = 0;
  const results: ResultLine[] = jobs.flatMap((j) =>
    (j?.results ?? []).map((r) => {
      const i = index++;
      return { label: labels?.[i] ?? `${itemName} ${r.id ?? i + 1}`, success: r.success, status: r.status };
    }),
  );

  const notified = useRef(false);
  useEffect(() => {
    if (done && !notified.current) {
      notified.current = true;
      onFinished();
    }
  }, [done, onFinished]);

  return (
    <Modal title="Operação em lote" onClose={onClose} footer={<Button onClick={onClose}>{done ? "Concluir" : "Fechar (continua na Zendesk)"}</Button>}>
      <div className="space-y-3">
        <p className="text-sm" role="status" aria-live="polite">
          {!done ? "Em andamento…" : problems.length ? `Falhou${problems[0]?.message ? `: ${problems[0].message}` : "."}` : queries.some((q) => q.isError) ? "Não foi possível consultar o andamento." : "Concluído."}
        </p>
        <div role="progressbar" aria-label="Progresso" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-3 overflow-hidden rounded-full bg-chip">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        {total > 0 && <p className="text-xs text-muted">{done ? total : progress} de {total}</p>}
        {done && results.length > 0 && <ResultSummary results={results} />}
      </div>
    </Modal>
  );
}
