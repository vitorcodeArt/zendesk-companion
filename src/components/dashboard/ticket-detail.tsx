"use client";

import { LuExternalLink, LuSparkles, LuTicket } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { priorityOf, type AdherenceRules } from "@/lib/dashboard/derive";
import type { NormalizedTicket } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import { AdherenceSection, HistorySection, LastCustomerMessage, SlaSection } from "./detail-sections";
import { NotesSection } from "./notes-section";
import { NeedsReconnectError, useTicketDetail } from "./use-ticket-detail";

export function TicketDetail({
  ticket,
  connectionId,
  reconnectHref,
  now,
  rules,
  onOpenClaude,
}: {
  ticket: NormalizedTicket | null;
  connectionId: string | null;
  reconnectHref: string;
  now: number;
  rules: AdherenceRules;
  onOpenClaude: () => void;
}) {
  const query = useTicketDetail(connectionId, ticket?.id ?? null);

  if (!ticket || !connectionId) {
    return (
      <div className="p-6">
        <EmptyState icon={LuTicket} title="Nenhum ticket selecionado" description="Escolha um ticket na lista." />
      </div>
    );
  }

  // Cabeçalho usa os dados já carregados na lista; o resto vem do detalhe.
  const t = query.data?.ticket ?? ticket;
  const pr = priorityOf(t.priority);
  const detail = query.data;

  return (
    <article className="flex flex-col gap-5 p-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="flex min-w-[11rem] flex-1 flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-muted">#{t.id}</span>
            <Badge tone="neutral" className="bg-chip text-text">{t.statusLabel}</Badge>
            <span className={cn("flex items-center gap-1.5 font-semibold", pr.text)}>
              <span aria-hidden className={cn("size-2 rounded-full", pr.dot)} />
              Prioridade {pr.label}
            </span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="hidden md:inline-flex xl:hidden" onClick={onOpenClaude}>
              <LuSparkles aria-hidden className="size-4" /> Claude
            </Button>
            <a href={t.url} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "outline", size: "sm" })}>
              <LuExternalLink aria-hidden className="size-4" /> Abrir na Zendesk
            </a>
          </div>
        </div>
        <h1 className="text-[22px] leading-7 font-bold break-words text-text">{t.subject}</h1>
        <p className="text-sm text-muted">
          {t.requesterName}
          {t.organizationName ? ` · ${t.organizationName}` : ""}
        </p>
      </header>

      {query.isError ? (
        query.error instanceof NeedsReconnectError ? (
          <ErrorState title="Reconecte a instância" description="As credenciais da Zendesk expiraram." reconnectHref={reconnectHref} />
        ) : (
          <ErrorState title="Não foi possível carregar o ticket" description="Tente novamente." onReconnect={() => query.refetch()} />
        )
      ) : !detail ? (
        <div className="space-y-5" aria-busy="true">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <>
          <SlaSection metrics={detail.slaMetrics} now={now} />
          <AdherenceSection detail={detail} now={now} rules={rules} />
          <LastCustomerMessage message={detail.lastRequesterComment} />
          <NotesSection connectionId={connectionId} ticketId={t.id} notes={detail.notes} now={now} />
          <HistorySection comments={detail.comments} now={now} />
        </>
      )}
    </article>
  );
}
