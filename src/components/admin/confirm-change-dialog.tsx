"use client";

import { useState } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { ChangeView } from "./change-view";
import { DiffView } from "./diff-view";
import { Modal } from "./overlay";

export type ConfirmRequest = {
  title: string;
  /** Recurso alterado: regras ganham a visão em blocos. */
  resource?: string;
  before: unknown;
  after: unknown;
  confirmLabel: string;
  /** Aviso extra (ex.: "o ID será novo"). */
  warning?: string | null;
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
        {request.resource ? (
          <ChangeView resource={request.resource} before={request.before as Record<string, unknown> | null} after={request.after as Record<string, unknown> | null} beforeLabel={request.beforeLabel} afterLabel={request.afterLabel} />
        ) : (
          <DiffView before={request.before} after={request.after} beforeLabel={request.beforeLabel} afterLabel={request.afterLabel} />
        )}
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
