"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LuCheck, LuLoaderCircle, LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { DraftDTO, NormalizedTicket } from "@/lib/dashboard/types";
import { discardDraft, sendDraft } from "@/lib/drafts/actions";
import { relativeTime } from "@/lib/dashboard/derive";

const area =
  "w-full resize-y rounded-lg border border-line bg-surface p-3 text-base text-text placeholder:text-muted " +
  "focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm";

function DraftCard({
  draft, ticket, connectionId, now,
}: { draft: DraftDTO; ticket: NormalizedTicket; connectionId: string; now: number }) {
  const qc = useQueryClient();
  const [text, setText] = useState(draft.body);
  const [confirming, setConfirming] = useState(false);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["ticket", connectionId, ticket.id] }),
      qc.invalidateQueries({ queryKey: ["dashboard"] }),
    ]);

  const send = useMutation({
    mutationFn: () => sendDraft({ draftId: draft.id, body: text }),
    onSuccess: async (r) => {
      if (!r.ok) return;
      setConfirming(false);
      await refresh();
    },
  });
  const discard = useMutation({
    mutationFn: () => discardDraft(draft.id),
    onSuccess: async (r) => { if (r.ok) await refresh(); },
  });

  const busy = send.isPending || discard.isPending;
  const error =
    send.data && !send.data.ok ? send.data.error
    : discard.data && !discard.data.ok ? discard.data.error
    : send.isError || discard.isError ? "Falha de rede. Tente novamente." : null;

  return (
    <li className="space-y-3 rounded-lg border border-line bg-surface-2 p-3">
      <label htmlFor={`draft-${draft.id}`} className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="font-semibold">Criado pelo Claude · {relativeTime(draft.createdAt, now)}</span>
      </label>
      <textarea
        id={`draft-${draft.id}`} rows={6} className={area} value={text}
        onChange={(e) => { setText(e.target.value); setConfirming(false); }}
      />

      {confirming ? (
        <div role="alertdialog" aria-labelledby={`confirm-${draft.id}`} className="space-y-3 rounded-lg border border-warning-fg bg-warning-bg p-3">
          <p id={`confirm-${draft.id}`} className="text-sm font-semibold text-warning-fg">
            Enviar como comentário PÚBLICO para {ticket.requesterName}?
          </p>
          <p className="text-xs text-text">O cliente verá esta mensagem no ticket #{ticket.id}. Não dá para desfazer.</p>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy || !text.trim()} onClick={() => send.mutate()}>
              {send.isPending && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
              {send.isPending ? "Enviando…" : "Confirmar envio"}
            </Button>
            <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy || !text.trim()} onClick={() => { send.reset(); setConfirming(true); }}>
            Aprovar e enviar
          </Button>
          <Button variant="outline" className="flex-1" disabled={busy} onClick={() => discard.mutate()}>
            {discard.isPending && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
            Descartar
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
    </li>
  );
}

/** Rascunhos PENDING que o Claude salvou via MCP para o ticket selecionado. Nada vai ao cliente sem aprovação. */
export function ClaudeDrafts({
  drafts, ticket, connectionId, now,
}: { drafts: DraftDTO[]; ticket: NormalizedTicket; connectionId: string; now: number }) {
  if (drafts.length === 0) return null;
  return (
    <section aria-labelledby="claude-drafts" className="space-y-2">
      <h3 id="claude-drafts" className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <LuSparkles aria-hidden className="size-3.5" /> Rascunhos do Claude
        <span className="rounded-full bg-info-bg px-2 py-0.5 text-info-fg">{drafts.length}</span>
      </h3>
      <p className="flex items-center gap-1 text-xs text-muted">
        <LuCheck aria-hidden className="size-3.5" /> Salvos pelo Claude via conector. Revise e edite antes de aprovar.
      </p>
      <ul className="space-y-3">
        {drafts.map((d) => (
          <DraftCard key={d.id} draft={d} ticket={ticket} connectionId={connectionId} now={now} />
        ))}
      </ul>
    </section>
  );
}
