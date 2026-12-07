"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuMessagesSquare } from "react-icons/lu";
import { ConversationPicker, Messages, messagingFetch, UserSummary } from "@/components/messaging/messaging-detail";
import type { ConversationDetail, UserDetail } from "@/lib/sunshine/types";

/** Mensageria do solicitante (só aparece em instâncias com a Sunshine configurada). */
export function MessagingSection({ connectionId, ticketId }: { connectionId: string; ticketId: number }) {
  const base = `/api/tickets/${connectionId}/${ticketId}/messaging`;
  const [chosen, setChosen] = useState("");
  const user = useQuery({
    queryKey: ["messaging", connectionId, ticketId],
    queryFn: ({ signal }) => messagingFetch<{ configured: boolean; detail?: UserDetail | null }>(base, signal),
    staleTime: 60_000,
    retry: false,
  });
  const messages = useQuery({
    enabled: Boolean(chosen),
    queryKey: ["messaging", connectionId, ticketId, chosen],
    queryFn: ({ signal }) => messagingFetch<ConversationDetail>(`${base}?conversation=${encodeURIComponent(chosen)}`, signal),
    staleTime: 30_000,
    retry: false,
  });
  if (user.data && !user.data.configured) return null;
  if (user.isPending) return null;

  return (
    <section aria-label="Mensageria do solicitante" className="space-y-3 rounded-lg border border-line p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-text">
        <LuMessagesSquare aria-hidden className="size-4" /> Mensageria
      </h3>
      {user.isError ? (
        <p role="alert" className="text-sm text-danger-fg">{user.error.message}</p>
      ) : !user.data.detail ? (
        <p className="text-xs text-muted">O solicitante não tem identidade de mensageria na Zendesk.</p>
      ) : (
        <>
          <UserSummary detail={user.data.detail} />
          <ConversationPicker conversations={user.data.detail.conversations} value={chosen} onChange={setChosen} />
          {chosen && (messages.isError ? <p role="alert" className="text-sm text-danger-fg">{messages.error.message}</p>
            : !messages.data ? <p role="status" className="text-xs text-muted">Carregando…</p>
            : <Messages detail={messages.data} />)}
        </>
      )}
    </section>
  );
}
