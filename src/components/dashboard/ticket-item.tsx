import { forwardRef } from "react";
import { LuClock, LuSparkles } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { ScoreBar } from "@/components/ui/score-bar";
import {
  adherenceTone, isWaiting, priorityOf, score, slaInfo, slaLabel, staleDays, type AdherenceRules,
} from "@/lib/dashboard/derive";
import type { NormalizedTicket } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

export function slaTone(state: ReturnType<typeof slaInfo>["state"]) {
  return state === "breached" ? "danger" : state === "risk" ? "warning" : "neutral";
}

export const TicketItem = forwardRef<
  HTMLButtonElement,
  {
    ticket: NormalizedTicket;
    now: number;
    rules: AdherenceRules;
    selected: boolean;
    /** Rascunhos do Claude aguardando aprovação. */
    drafts?: number;
    onSelect: () => void;
  }
>(function TicketItem({ ticket, now, rules, selected, drafts = 0, onSelect }, ref) {
  const pr = priorityOf(ticket.priority);
  const sla = slaInfo(ticket, now);
  const days = staleDays(ticket, now, rules);
  return (
    <button
      ref={ref}
      type="button"
      data-key={ticket.key}
      onClick={onSelect}
      aria-current={selected}
      tabIndex={selected ? 0 : -1}
      className={cn(
        "flex min-h-11 w-full flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors duration-150",
        "focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none",
        selected ? "border-sel-ring bg-sel-bg" : "border-transparent hover:bg-surface-2",
      )}
    >
      <span className="flex items-center gap-2 text-xs">
        <span className="text-muted">#{ticket.id}</span>
        <span className={cn("flex items-center gap-1.5 font-semibold", pr.text)}>
          <span aria-hidden className={cn("size-2 rounded-full", pr.dot)} />
          {pr.label}
        </span>
        <span className="min-w-0 truncate text-muted">· {ticket.statusLabel}</span>
        <ScoreBar score={score(ticket, now, rules)} className="ml-auto" />
      </span>
      <span className="line-clamp-2 text-sm font-semibold text-text">{ticket.subject}</span>
      <span className="truncate text-xs text-muted">
        {ticket.requesterName}
        {ticket.organizationName ? ` · ${ticket.organizationName}` : ""}
      </span>
      <span className="flex flex-wrap gap-1.5">
        <Badge tone={slaTone(sla.state)} icon={LuClock}>{slaLabel(sla)}</Badge>
        <Badge tone={adherenceTone(days, rules)}>{days}d sem atualizar</Badge>
        {isWaiting(ticket) && <Badge tone="info">Cliente aguardando</Badge>}
        {drafts > 0 && (
          <Badge tone="info" icon={LuSparkles}>{drafts} {drafts === 1 ? "rascunho do Claude" : "rascunhos do Claude"}</Badge>
        )}
      </span>
    </button>
  );
});
