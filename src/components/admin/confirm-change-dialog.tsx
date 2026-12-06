"use client";

import { useMemo, useState } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { diffJson, type DiffRow } from "@/lib/admin/diff";
import { cn } from "@/lib/utils";
import { Modal } from "./overlay";

const rowCls: Record<DiffRow["kind"], { left: string; right: string }> = {
  same: { left: "", right: "" },
  changed: { left: "bg-danger-bg text-danger-fg", right: "bg-success-bg text-success-fg" },
  removed: { left: "bg-danger-bg text-danger-fg", right: "" },
  added: { left: "", right: "bg-success-bg text-success-fg" },
};

/** Diff lado a lado (antes/depois) em JSON, com as linhas alteradas destacadas. */
export function DiffView({ before, after, beforeLabel = "Antes", afterLabel = "Depois" }: { before: unknown; after: unknown; beforeLabel?: string; afterLabel?: string }) {
  const { rows, changes } = useMemo(() => diffJson(before, after), [before, after]);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted" role="status">
        {changes === 0 ? "Nenhuma diferença." : `${changes} ${changes === 1 ? "linha alterada" : "linhas alteradas"}.`}
      </p>
      <div className="relative overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[40rem] table-fixed border-collapse font-mono text-xs">
          <caption className="sr-only">Diferenças entre {beforeLabel} e {afterLabel}</caption>
          <thead>
            <tr className="bg-surface-2 text-left text-muted">
              <th scope="col" className="w-1/2 px-3 py-1.5 font-semibold">{beforeLabel}</th>
              <th scope="col" className="w-1/2 border-l border-line px-3 py-1.5 font-semibold">{afterLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className={cn("px-3 py-0.5 break-all whitespace-pre-wrap", rowCls[r.kind].left)}>{r.left ?? " "}</td>
                <td className={cn("border-l border-line px-3 py-0.5 break-all whitespace-pre-wrap", rowCls[r.kind].right)}>{r.right ?? " "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type ConfirmRequest = {
  title: string;
  before: unknown;
  after: unknown;
  confirmLabel: string;
  /** Aviso extra (ex.: "o ID será novo"). */
  warning?: string | null;
  /** A regra em português, antes e depois. */
  summary?: { before?: string; after?: string };
  /** Ação destrutiva: exige digitar o subdomínio da instância. */
  destructive?: boolean;
  beforeLabel?: string;
  afterLabel?: string;
  run: () => Promise<void>;
};

/** Confirmação de toda escrita: mostra o diff e, nas destrutivas, exige digitar o subdomínio. */
export function ConfirmChangeDialog({ request, subdomain, onClose }: { request: ConfirmRequest; subdomain: string; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const okToRun = !request.destructive || typed.trim().toLowerCase() === subdomain.toLowerCase();

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await request.run();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir a operação.");
      setBusy(false);
    }
  }

  return (
    <Modal
      title={request.title} onClose={onClose} wide busy={busy}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button onClick={confirm} disabled={busy || !okToRun} className={request.destructive ? "bg-danger-fg hover:bg-danger-fg hover:opacity-90" : undefined}>
            {busy ? "Aplicando…" : request.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Instância: <b className="text-text">{subdomain}.zendesk.com</b>. Revise as diferenças antes de aplicar.
        </p>
        {request.warning && (
          <p role="alert" className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
            <LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {request.warning}
          </p>
        )}
        {(request.summary?.before || request.summary?.after) && (
          <dl className="grid gap-2 text-sm md:grid-cols-2">
            <div className="rounded-lg bg-surface-2 p-3"><dt className="text-xs font-semibold text-muted">{request.beforeLabel ?? "Antes"}</dt><dd>{request.summary.before || "—"}</dd></div>
            <div className="rounded-lg bg-surface-2 p-3"><dt className="text-xs font-semibold text-muted">{request.afterLabel ?? "Depois"}</dt><dd>{request.summary.after || "—"}</dd></div>
          </dl>
        )}
        <DiffView before={request.before} after={request.after} beforeLabel={request.beforeLabel} afterLabel={request.afterLabel} />
        {request.destructive && (
          <label className="block space-y-1.5 text-sm">
            <span>
              Ação destrutiva. Para confirmar, digite o subdomínio <b className="font-mono">{subdomain}</b>:
            </span>
            <input
              data-autofocus value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false}
              aria-label={`Digite ${subdomain} para confirmar`}
              className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 font-mono text-base focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm"
            />
          </label>
        )}
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      </div>
    </Modal>
  );
}
