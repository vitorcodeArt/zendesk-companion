"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LuCheck, LuClipboardCopy, LuExternalLink, LuLoaderCircle, LuMaximize2, LuMinimize2, LuSparkles, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { ClaudeDrafts } from "./claude-drafts";
import { ClientSection } from "./client-section";
import { CommentList } from "./detail-sections";
import { useClientLink } from "./use-client-link";
import { buildClaudePrompt, TASK_LABELS, type ClaudeTask } from "@/lib/claude/prompt";
import type { AdherenceRules } from "@/lib/dashboard/derive";
import type { NormalizedTicket, TicketDetailResponse } from "@/lib/dashboard/types";
import { postPublicReply } from "@/lib/tickets/actions";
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
 * traz a resposta de volta e, se aprovar, o app publica o comentário público no ticket.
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
  // Confirmação e "enviado" valem só para o ticket em que foram acionados.
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const key = ticket?.key ?? "";

  // Trocar de ticket fecha a confirmação de envio (padrão React: ajustar estado durante o render).
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    setLastKey(key);
    setConfirmKey(null);
    setCopied(null);
  }
  const cur: Texts = texts[key] ?? { summary: "", draft: "" };
  const confirming = confirmKey === key && key !== "";
  const setFor = (k: string, patch: Partial<Texts>) =>
    setTexts((t) => ({ ...t, [k]: { ...(t[k] ?? { summary: "", draft: "" }), ...patch } }));
  const set = (patch: Partial<Texts>) => setFor(key, patch);
  const noteCount = detail?.notes.length ?? 0;
  const client = useClientLink(connectionId, ticket).data;
  const clientInstance = client?.instances.find((i) => i.id === client.link?.targetConnectionId)?.subdomain ?? null;

  const send = useMutation({
    // tudo vem das variáveis: trocar de ticket no meio do envio não afeta o resultado
    mutationFn: (v: { key: string; connectionId: string; ticketId: number; body: string }) =>
      postPublicReply({ connectionId: v.connectionId, ticketId: String(v.ticketId), body: v.body }),
    onSuccess: async (r, v) => {
      if (!r.ok) return;
      setConfirmKey((k) => (k === v.key ? null : k));
      setSent(v.key);
      setFor(v.key, { draft: "" });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ticket", v.connectionId, v.ticketId] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
  const sendingThis = send.variables?.key === key;
  const sendError = !sendingThis ? null : send.data && !send.data.ok ? send.data.error : send.isError ? "Falha de rede ao enviar." : null;

  async function copyFor(task: ClaudeTask) {
    if (!detail) return;
    const ok = await copyText(buildClaudePrompt(task, detail, now, rules, clientInstance));
    setCopied(ok ? task : "failed");
  }

  const canSend = Boolean(ticket && connectionId && cur.draft.trim() && !send.isPending);
  const pendingThis = send.isPending && sendingThis;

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

            <div className="overflow-hidden rounded-lg border border-line">
              <label htmlFor="claude-draft" className="block border-b border-line bg-surface-2 px-4 py-2 text-xs font-semibold text-muted">
                Rascunho de resposta pública
              </label>
              <div className="space-y-3 p-3">
                <textarea
                  id="claude-draft" rows={7} className={area} value={cur.draft}
                  onChange={(e) => { set({ draft: e.target.value }); setConfirmKey(null); setSent(null); }}
                  placeholder="Cole aqui o rascunho. Você pode editá-lo antes de enviar."
                />

                {confirming ? (
                  <div role="alertdialog" aria-labelledby="confirm-title" className="space-y-3 rounded-lg border border-warning-fg bg-warning-bg p-3">
                    <p id="confirm-title" className="text-sm font-semibold text-warning-fg">
                      Enviar como comentário PÚBLICO para {ticket.requesterName}?
                    </p>
                    <p className="text-xs text-text">O cliente verá esta mensagem no ticket #{ticket.id}. Não dá para desfazer.</p>
                    <div className="flex gap-2">
                      <Button
                        className="flex-1"
                        disabled={!canSend}
                        onClick={() => send.mutate({ key, connectionId: connectionId!, ticketId: ticket.id, body: cur.draft })}
                      >
                        {pendingThis && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
                        {pendingThis ? "Enviando…" : "Confirmar envio"}
                      </Button>
                      <Button variant="outline" className="flex-1" disabled={pendingThis} onClick={() => setConfirmKey(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button className="flex-1" disabled={!canSend} onClick={() => { send.reset(); setSent(null); setConfirmKey(key); }}>
                      Aprovar e enviar
                    </Button>
                    <Button variant="outline" className="flex-1" disabled={!cur.draft} onClick={() => set({ draft: "" })}>
                      Limpar
                    </Button>
                  </div>
                )}

                {sendError && <p role="alert" className="text-sm text-danger-fg">{sendError}</p>}
                {sent === key && (
                  <p role="status" className="flex items-center gap-1.5 text-sm text-success-fg">
                    <LuCheck aria-hidden className="size-4" /> Resposta enviada ao cliente.
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
        </div>
      )}
    </>
  );
}
