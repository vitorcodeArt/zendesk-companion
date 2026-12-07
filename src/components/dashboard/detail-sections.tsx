"use client";

import { useState } from "react";
import { LuChevronDown, LuChevronUp } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  adherenceTone, customerWaiting, pickSlaMetrics, relativeTime, slaCardState, slaCardText, staleDays,
  type AdherenceRules, type SlaCard,
} from "@/lib/dashboard/derive";
import type { SlaMetric, TicketComment, TicketDetailResponse } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

const cardStyle: Record<SlaCard["state"], string> = {
  achieved: "border-line bg-surface",
  paused: "border-line bg-surface",
  none: "border-line bg-surface",
  breached: "border-transparent bg-danger-bg",
  risk: "border-transparent bg-warning-bg",
  active: "border-line bg-surface",
};
const valueStyle: Record<SlaCard["state"], string> = {
  achieved: "text-success-fg",
  paused: "text-muted",
  none: "text-muted",
  breached: "text-danger-fg",
  risk: "text-warning-fg",
  active: "text-text",
};

export function SlaSection({ metrics, now }: { metrics: SlaMetric[]; now: number }) {
  const m = pickSlaMetrics(metrics);
  const cards = [
    ["Primeira resposta", m.first],
    ["Próxima resposta", m.next],
    ["Resolução", m.resolution],
  ] as const;
  return (
    <section aria-labelledby="sla-title" className="space-y-3">
      <h2 id="sla-title" className="text-base font-bold text-text">SLA</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
        {cards.map(([label, metric]) => {
          const state = slaCardState(metric, now);
          return (
            <div key={label} className={cn("rounded-lg border p-3", cardStyle[state.state])}>
              <p className="text-xs text-muted">{label}</p>
              <p className={cn("text-sm font-bold", valueStyle[state.state])}>{slaCardText(state)}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function AdherenceSection({ detail, now, rules }: { detail: TicketDetailResponse; now: number; rules: AdherenceRules }) {
  const days = staleDays(detail.ticket, now, rules);
  const tone = adherenceTone(days, rules);
  const color = { success: "text-success-fg", warning: "text-warning-fg", danger: "text-danger-fg" }[tone];
  const waiting = customerWaiting(detail.lastPublicAgentReplyAt, detail.lastRequesterCommentAt);
  return (
    <section aria-labelledby="adh-title" className="space-y-3">
      <h2 id="adh-title" className="text-base font-bold text-text">Aderência com o cliente</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-line bg-surface p-4">
        <p className="flex items-baseline gap-1.5">
          <span className={cn("text-[34px] leading-10 font-bold tabular-nums", color)}>{days}</span>
          <span className={cn("text-sm font-semibold", color)}>{days === 1 ? "dia" : "dias"}</span>
        </p>
        <div className="min-w-[14rem] flex-1 space-y-0.5 text-sm">
          <p className="text-text">
            Sua última resposta pública: <b>{relativeTime(detail.lastPublicAgentReplyAt, now)}</b>
          </p>
          <p className="text-muted">Última mensagem do cliente: {relativeTime(detail.lastRequesterCommentAt, now)}</p>
        </div>
        {waiting && <Badge tone="info">Cliente aguardando sua resposta</Badge>}
      </div>
    </section>
  );
}

export function LastCustomerMessage({ message }: { message: TicketDetailResponse["lastRequesterComment"] }) {
  if (!message) return null;
  return (
    <section aria-labelledby="last-msg" className="space-y-2 rounded-lg bg-surface-2 p-4">
      <h2 id="last-msg" className="text-sm font-semibold text-text">Última mensagem do cliente</h2>
      <p className="text-sm whitespace-pre-wrap break-words text-text">{message.body || "(sem texto)"}</p>
    </section>
  );
}

export function HistorySection({ comments, now }: { comments: TicketComment[]; now: number }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? LuChevronUp : LuChevronDown;
  return (
    <section aria-labelledby="hist-title" className="space-y-3">
      <Button
        variant="ghost"
        className="-ml-3"
        aria-expanded={open}
        aria-controls="hist-body"
        onClick={() => setOpen((o) => !o)}
      >
        <span id="hist-title" className="text-base font-bold">Histórico</span>
        <span className="font-normal text-muted">({comments.length})</span>
        <Icon aria-hidden className="size-4" />
      </Button>
      {open && <CommentList id="hist-body" comments={comments} now={now} />}
    </section>
  );
}

export function CommentList({ id, comments, now }: { id?: string; comments: TicketComment[]; now: number }) {
  return (
    <ul id={id} className="space-y-2">
      {comments.length === 0 && <li className="text-sm text-muted">Sem comentários.</li>}
      {comments.map((c) => (
        <li
          key={c.id}
          className={cn("space-y-1 rounded-lg border p-3", c.isPublic ? "border-line bg-surface" : "border-transparent bg-warning-bg")}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-semibold text-text">{c.authorName}</span>
            {!c.isPublic && <Badge tone="warning">Nota interna</Badge>}
            <span title={new Date(c.createdAt).toLocaleString("pt-BR")}>{relativeTime(c.createdAt, now)}</span>
          </div>
          <p className="text-sm whitespace-pre-wrap break-words text-text">{c.body || "(sem texto)"}</p>
        </li>
      ))}
    </ul>
  );
}
