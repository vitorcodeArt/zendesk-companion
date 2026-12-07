"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LuCheck, LuSparkles } from "react-icons/lu";
import type { DraftDTO, NormalizedTicket } from "@/lib/dashboard/types";
import { discardDraft, sendDraft } from "@/lib/drafts/actions";
import { relativeTime } from "@/lib/dashboard/derive";
import { textToHtml } from "@/lib/tickets/rich-text";
import { ReplyComposer } from "./reply-composer";

function DraftCard({
  draft, ticket, connectionId, now,
}: { draft: DraftDTO; ticket: NormalizedTicket; connectionId: string; now: number }) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["ticket", connectionId, ticket.id] }),
      qc.invalidateQueries({ queryKey: ["dashboard"] }),
    ]);
  const discard = useMutation({
    mutationFn: () => discardDraft(draft.id),
    onSuccess: async (r) => { if (r.ok) await refresh(); },
  });
  const error = discard.data && !discard.data.ok ? discard.data.error : discard.isError ? "Falha de rede. Tente novamente." : null;

  return (
    <li className="space-y-3 rounded-lg border border-line bg-surface-2 p-3">
      <p className="text-xs font-semibold text-muted">Criado pelo Claude · {relativeTime(draft.createdAt, now)}</p>
      <ReplyComposer
        label="Rascunho do Claude"
        connectionId={connectionId}
        ticketId={ticket.id}
        requesterName={ticket.requesterName}
        initialHtml={textToHtml(draft.body)}
        send={(payload) => sendDraft({ draftId: draft.id, ...payload })}
        onSent={refresh}
        secondary={{ label: "Descartar", busy: discard.isPending, onClick: () => discard.mutate() }}
      />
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
