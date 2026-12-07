"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuCheck, LuClipboardCopy, LuExternalLink, LuMaximize2, LuMinimize2, LuSparkles, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { ClaudeDrafts } from "./claude-drafts";
import { ReplyComposer } from "./reply-composer";
import { ClientSection } from "./client-section";
import { MessagingSection } from "./messaging-section";
import { CommentList } from "./detail-sections";
import { useClientLink } from "./use-client-link";
import { buildClaudePrompt, TASK_LABELS, type ClaudeTask } from "@/lib/claude/prompt";
import type { AdherenceRules } from "@/lib/dashboard/derive";
import type { NormalizedTicket, TicketDetailResponse } from "@/lib/dashboard/types";
import { postReply } from "@/lib/tickets/actions";
import { cn } from "@/lib/utils";

const TASKS: ClaudeTask[] = ["draft", "summary", "next"];

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // fallback para contextos sem Clipboard API
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

const area =
  "w-full resize-y rounded-lg border border-line bg-surface p-3 text-base text-text placeholder:text-muted " +
  "focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm";

type Texts = { summary: string; draft: string };

/**
 * Fluxo manual (sem API): o app monta o contexto e copia; o usuário cola no claude.ai,
 * traz a resposta de volta e, se aprovar, o app publica o comentário (público ou nota interna) no ticket.
 */
export function ClaudePanel({
  ticket,
  connectionId,
  detail,
  rules,
  now,
  expanded,
  onExpand,
  onClose,
}: {
  ticket: NormalizedTicket | null;
  connectionId: string | null;
  detail: TicketDetailResponse | undefined;
  rules: AdherenceRules;
  now: number;
  /** Visão ampliada: histórico de um lado, Claude do outro. */
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Textos ficam só em memória, por ticket (podem conter dados de clientes).
  const [texts, setTexts] = useState<Record<string, Texts>>({});
  const [copied, setCopied] = useState<ClaudeTask | "failed" | null>(null);

  const key = ticket?.key ?? "";

  // Trocar de ticket limpa o aviso de "copiado" (padrão React: ajustar estado durante o render).
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    setLastKey(key);
    setCopied(null);
  }
  const cur: Texts = texts[key] ?? { summary: "", draft: "" };
  const setFor = (k: string, patch: Partial<Texts>) =>
    setTexts((t) => ({ ...t, [k]: { ...(t[k] ?? { summary: "", draft: "" }), ...patch } }));
  const set = (patch: Partial<Texts>) => setFor(key, patch);
  const noteCount = detail?.notes.length ?? 0;
  const client = useClientLink(connectionId, ticket).data;
  const clientInstance = client?.instances.find((i) => i.id === client.link?.targetConnectionId)?.subdomain ?? null;

  async function copyFor(task: ClaudeTask) {
    if (!detail) return;
    const ok = await copyText(buildClaudePrompt(task, detail, now, rules, clientInstance));
    setCopied(ok ? task : "failed");
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line p-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#D97757] text-white">
          <LuSparkles aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm leading-tight font-bold text-text">Claude</h2>
          <p className="truncate text-xs text-muted">{expanded && ticket ? `#${ticket.id} · ${ticket.subject}` : "Assistente do ticket"}</p>
        </div>
        <Button
          variant="ghost" size="sm" className="hidden md:inline-flex md:min-w-9" disabled={!ticket}
          aria-label={expanded ? "Reduzir painel do Claude" : "Ampliar painel do Claude"}
          title={expanded ? "Reduzir (Esc)" : "Ampliar"} onClick={() => onExpand(!expanded)}
        >
          {expanded ? <LuMinimize2 aria-hidden className="size-4" /> : <LuMaximize2 aria-hidden className="size-4" />}
        </Button>
        <Button variant="ghost" size="sm" className={cn("md:min-w-9 xl:hidden", expanded && "hidden")} aria-label="Fechar painel do Claude" onClick={onClose}>
          <LuX aria-hidden className="size-4" />
        </Button>
      </div>

      {!ticket ? (
        <p className="p-4 text-sm text-muted">Selecione um ticket para usar o Claude com o contexto dele.</p>
      ) : (
        <div className={cn(expanded && "grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2")}>
        {expanded && (
          <section aria-label="Histórico do ticket" className="hidden min-h-0 space-y-3 overflow-y-auto border-r border-line p-4 lg:block">
            <h3 className="text-sm font-bold text-text">Histórico recente{detail ? ` (${detail.comments.length})` : ""}</h3>
            {detail ? <CommentList comments={detail.comments} now={now} /> : <p className="text-sm text-muted">Carregando…</p>}
          </section>
        )}
        <div className={cn("flex flex-col gap-4 p-4", expanded && "min-h-0 overflow-y-auto")}>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            Contexto:
            {[`#${ticket.id}`, `${noteCount} ${noteCount === 1 ? "nota" : "notas"}`, "histórico", "SLA"].map((c, i) => (
              <span key={c} className={cn("rounded-md bg-chip px-2 py-0.5 text-text", i === 0 && "font-semibold")}>{c}</span>
            ))}
          </p>

          {client && connectionId && <ClientSection key={ticket.key} ticket={ticket} connectionId={connectionId} data={client} />}

          {connectionId && <MessagingSection key={`msg-${ticket.key}`} connectionId={connectionId} ticketId={ticket.id} />}

          {detail && connectionId && (
            <ClaudeDrafts drafts={detail.drafts ?? []} ticket={ticket} connectionId={connectionId} now={now} />
          )}

          <section aria-labelledby="claude-step1" className="space-y-2">
            <h3 id="claude-step1" className="text-xs font-semibold text-muted">1. Copie o contexto e cole no Claude</h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Ações do Claude">
              {TASKS.map((task) => (
                <button
                  key={task}
                  type="button"
                  disabled={!detail}
                  onClick={() => copyFor(task)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-150 md:min-h-9",
                    "focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none disabled:opacity-50",
                    copied === task ? "bg-success-bg text-success-fg" : "bg-chip text-text hover:bg-line",
                  )}
                >
                  {copied === task ? <LuCheck aria-hidden className="size-4" /> : <LuClipboardCopy aria-hidden className="size-4" />}
                  {TASK_LABELS[task]}
                </button>
              ))}
            </div>
            <p className="min-h-5 text-xs text-muted" role="status" aria-live="polite">
              {copied === "failed" ? (
                <span className="text-danger-fg">Não foi possível copiar. Verifique a permissão da área de transferência.</span>
              ) : copied ? (
                <>
                  Copiado! Cole numa conversa em{" "}
                  <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-sel-ring underline">
                    claude.ai <LuExternalLink aria-hidden className="size-3" />
                  </a>
                  .
                </>
              ) : !detail ? (
                "Carregando o contexto do ticket…"
              ) : (
                "O contexto inclui o ticket, SLA, suas notas e os últimos comentários."
              )}
            </p>
          </section>

          <section aria-labelledby="claude-step2" className="space-y-3">
            <h3 id="claude-step2" className="text-xs font-semibold text-muted">2. Cole a resposta do Claude</h3>

            <div className="space-y-1.5 rounded-lg bg-surface-2 p-3">
              <label htmlFor="claude-summary" className="text-sm font-semibold text-text">Resumo</label>
              <textarea
                id="claude-summary" rows={4} className={area} value={cur.summary}
                onChange={(e) => set({ summary: e.target.value })}
                placeholder="Cole aqui o resumo (ou o próximo passo) sugerido pelo Claude"
              />
            </div>

            {connectionId && (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-text">Sua resposta</h4>
                <ReplyComposer
                  key={ticket.key}
                  label="Resposta do ticket"
                  connectionId={connectionId}
                  ticketId={ticket.id}
                  requesterName={ticket.requesterName}
                  initialHtml={cur.draft}
                  onChange={(draft) => setFor(ticket.key, { draft })}
                  send={(payload) => postReply({ connectionId, ticketId: String(ticket.id), ...payload })}
                  onSent={() => {
                    setFor(ticket.key, { draft: "" });
                    return Promise.all([
                      qc.invalidateQueries({ queryKey: ["ticket", connectionId, ticket.id] }),
                      qc.invalidateQueries({ queryKey: ["dashboard"] }),
                    ]);
                  }}
                  secondary={{ label: "Limpar" }}
                />
                <p className="text-xs text-muted">Cole o texto do Claude, formate e inclua imagens (colar, arrastar ou pelo botão, até 4 MB cada).</p>
              </div>
            )}
          </section>
        </div>
        </div>
      )}
    </>
  );
}
