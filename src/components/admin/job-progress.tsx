"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { getJob } from "./use-admin";
import { Modal } from "./overlay";

const DONE = new Set(["completed", "failed", "killed"]);

/** Acompanha um job_status da Zendesk (polling em /api/v2/job_statuses/{id}) e mostra o progresso. */
export function JobProgress({ connectionId, jobId, onFinished, onClose }: { connectionId: string; jobId: string; onFinished: () => void; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["admin", connectionId, "job", jobId],
    queryFn: () => getJob(connectionId, jobId),
    refetchInterval: (query) => (query.state.data && DONE.has(query.state.data.job.status) ? false : 1500),
    retry: 2,
  });
  const job = q.data?.job;
  const done = Boolean(job && DONE.has(job.status));
  const pct = job?.total ? Math.min(100, Math.round(((job.progress ?? 0) / job.total) * 100)) : done ? 100 : 0;

  useEffect(() => {
    if (done) onFinished();
  }, [done, onFinished]);

  return (
    <Modal title="Operação em lote" onClose={onClose} footer={<Button onClick={onClose} disabled={!done && !q.isError}>{done ? "Concluir" : "Fechar"}</Button>}>
      <div className="space-y-3">
        <p className="text-sm" role="status" aria-live="polite">
          {q.isError ? "Não foi possível consultar o andamento." : !job ? "Iniciando…" : job.status === "completed" ? "Concluído." : job.status === "failed" || job.status === "killed" ? `Falhou${job.message ? `: ${job.message}` : "."}` : "Em andamento…"}
        </p>
        <div role="progressbar" aria-label="Progresso" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-3 overflow-hidden rounded-full bg-chip">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        {job?.total != null && <p className="text-xs text-muted">{job.progress ?? 0} de {job.total}</p>}
      </div>
    </Modal>
  );
}
