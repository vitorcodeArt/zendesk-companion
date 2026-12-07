"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LuDownload } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ResourceDiff, SnapshotData } from "@/lib/admin/snapshot";
import { useAdmin } from "./admin-context";
import { formatWhen } from "./change-labels";
import { DiffView } from "./confirm-change-dialog";
import { control } from "./controls";
import { download } from "./download";
import { Modal } from "./overlay";
import { adminFetch } from "./use-admin";

type Row = { id: string; createdAt: string; summary: { counts: Record<string, number>; warnings: Record<string, string> } };
const total = (r: Row) => Object.values(r.summary.counts).reduce((a, b) => a + b, 0);

function Changes({ diff }: { diff: ResourceDiff[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!diff.length) return <p className="text-sm">Nenhuma diferença entre os dois backups.</p>;
  return (
    <div className="space-y-4">
      {diff.map((r) => (
        <section key={r.resource} aria-label={r.label} className="space-y-1">
          <h3 className="text-sm font-bold">{r.label}</h3>
          {r.skipped ? <p className="text-sm text-muted">{r.skipped}</p> : <p className="text-xs text-muted">{r.added.length} novos · {r.removed.length} removidos · {r.changed.length} alterados</p>}
          <ul className="divide-y divide-line">
            {[
              ...r.added.map((i) => ({ ...i, kind: "Novo", before: null as unknown })),
              ...r.removed.map((i) => ({ ...i, kind: "Removido", after: null as unknown })),
              ...r.changed.map((i) => ({ ...i, kind: "Alterado" })),
            ].map((i) => {
              const key = `${r.resource}:${i.id}`;
              return (
                <li key={key}>
                  <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} className="min-h-11 w-full rounded text-left text-sm focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none md:min-h-9">
                    <b>{i.kind}:</b> {i.title} <span className="font-mono text-xs text-muted">#{i.id}</span>
                  </button>
                  {open === key && <DiffView before={i.before} after={i.after} beforeLabel="Backup antigo" afterLabel="Backup novo" />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function BackupsCard() {
  const { connectionId, subdomain } = useAdmin();
  const qc = useQueryClient();
  const key = ["admin", connectionId, "snapshots"];
  const list = useQuery({ queryKey: key, queryFn: () => adminFetch<{ snapshots: Row[] }>(connectionId, "snapshots"), retry: false });
  const [pair, setPair] = useState<{ a: string; b: string }>({ a: "", b: "" });
  const [compare, setCompare] = useState<{ a: string; b: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const diff = useQuery({
    queryKey: ["admin", connectionId, "snapshot-diff", compare],
    enabled: compare !== null,
    queryFn: () => adminFetch<{ resources: ResourceDiff[] }>(connectionId, `snapshots/diff?a=${compare!.a}&b=${compare!.b}`),
    retry: false,
  });

  async function save(id: string) {
    setError(null);
    try {
      const data = await adminFetch<SnapshotData>(connectionId, `snapshots/${id}`);
      download(`${subdomain}-config-${data.takenAt.slice(0, 19).replaceAll(":", "-")}.json`, JSON.stringify(data, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível baixar.");
    }
  }
  const create = useMutation({
    mutationFn: () => adminFetch<{ snapshot: Row }>(connectionId, "snapshots", { method: "POST" }),
    onSuccess: async ({ snapshot }) => {
      await qc.invalidateQueries({ queryKey: key });
      await save(snapshot.id);
    },
  });
  const rows = list.data?.snapshots ?? [];
  const label = (r: Row) => `${formatWhen(r.createdAt)} · ${total(r)} itens`;
  const warnings = create.data ? Object.entries(create.data.snapshot.summary.warnings) : [];

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-sm font-bold">Backup da configuração</h2>
        <Button size="sm" disabled={create.isPending} onClick={() => create.mutate()}>
          <LuDownload aria-hidden className="size-4" /> {create.isPending ? "Exportando…" : "Exportar configuração"}
        </Button>
      </div>
      <p className="text-xs text-muted">Gatilhos, regras, campos, formulários, status, grupos e conteúdo dinâmico. Sem usuários e sem segredos. O arquivo é baixado e uma cópia fica guardada aqui.</p>
      {(create.isError || error || list.isError) && <p role="alert" className="text-sm text-danger-fg">{create.error?.message ?? error ?? list.error?.message}</p>}
      {warnings.length > 0 && <p role="status" className="rounded-lg bg-warning-bg p-2 text-xs text-warning-fg">Backup parcial: {warnings.map(([k, v]) => `${k} (${v})`).join("; ")}</p>}
      {rows.length > 0 && (
        <ul className="max-h-48 divide-y divide-line overflow-y-auto" aria-label="Backups guardados">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-1 text-sm">
              <span className="flex-1">{label(r)}</span>
              <Button variant="ghost" size="sm" aria-label={`Baixar backup de ${formatWhen(r.createdAt)}`} onClick={() => save(r.id)}><LuDownload aria-hidden className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 1 && (
        <div className="flex flex-wrap items-end gap-2">
          {(["a", "b"] as const).map((side) => (
            <label key={side} className="min-w-40 flex-1 space-y-1 text-xs text-muted">
              {side === "a" ? "Comparar de" : "para"}
              <select className={control} value={pair[side]} onChange={(e) => setPair((p) => ({ ...p, [side]: e.target.value }))}>
                <option value="">Escolha…</option>
                {rows.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}
              </select>
            </label>
          ))}
          <Button variant="outline" size="sm" disabled={!pair.a || !pair.b || pair.a === pair.b} onClick={() => setCompare(pair)}>Comparar</Button>
        </div>
      )}
      {compare && (
        <Modal title="Diferenças entre backups" wide onClose={() => setCompare(null)} footer={<Button onClick={() => setCompare(null)}>Fechar</Button>}>
          {diff.isPending ? <p role="status">Comparando…</p> : diff.isError ? <p role="alert" className="text-danger-fg">{diff.error.message}</p> : <Changes diff={diff.data.resources} />}
        </Modal>
      )}
    </Card>
  );
}
