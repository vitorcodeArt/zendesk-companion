import {
  customerWaiting, pickSlaMetrics, priorityOf, relativeTime, slaCardState, slaCardText, staleDays,
  type AdherenceRules,
} from "@/lib/dashboard/derive";
import type { TicketDetailResponse } from "@/lib/dashboard/types";

export type ClaudeTask = "draft" | "summary" | "next";

export const TASK_LABELS: Record<ClaudeTask, string> = {
  draft: "Rascunhar resposta",
  summary: "Resumir histórico",
  next: "Próximo passo",
};

const INSTRUCTIONS: Record<ClaudeTask, string> = {
  draft:
    "Escreva um rascunho de RESPOSTA PÚBLICA ao cliente, em português do Brasil, com tom cordial, claro e objetivo. " +
    "Use as notas do agente (soluções e passos) como fatos. Não invente informações, prazos ou promessas: " +
    "se faltar algum dado, deixe entre [colchetes] para eu completar. Não mencione notas internas. " +
    "Responda SOMENTE com o texto da mensagem, sem comentários antes ou depois.",
  summary:
    "Resuma o caso em até 5 linhas: qual é o problema, o que já foi feito, qual a situação atual e o que está pendente. " +
    "Seja direto e use apenas as informações abaixo.",
  next:
    "Sugira de 1 a 3 próximos passos para mim (o agente), em ordem de prioridade, considerando o SLA, " +
    "a aderência com o cliente e o histórico. Para cada passo, diga o motivo em uma frase.",
};

const KIND_LABEL = { NOTE: "Nota", SOLUTION: "Solução", STEP: "Passo" } as const;
const ROLE_LABEL = { requester: "Cliente", agent: "Agente", other: "Outro" } as const;

/** Subdomínio da instância do ticket, tirado do link dele. */
const instanceOf = (url: string) => /^https:\/\/([a-z0-9-]+)\.zendesk\.com\//i.exec(url)?.[1] ?? null;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Contexto do ticket em texto (ticket, SLA, aderência, notas do agente e histórico).
 * Compartilhado pelo prompt copiado para o claude.ai e pela tool `get_ticket_context` do MCP.
 * Inclui comentários internos (o usuário é agente).
 */
export function buildTicketContext(d: TicketDetailResponse, now: number, rules: AdherenceRules, clientInstance?: string | null): string {
  const t = d.ticket;
  const sla = pickSlaMetrics(d.slaMetrics);
  const slaLine = (label: string, m: Parameters<typeof slaCardState>[0]) => `- ${label}: ${slaCardText(slaCardState(m, now))}`;
  const days = staleDays(t, now, rules);
  const waiting = customerWaiting(d.lastPublicAgentReplyAt, d.lastRequesterCommentAt);

  const notes = [...d.notes].reverse(); // mais antiga primeiro
  const instance = instanceOf(t.url);
  const parts = [
    "=== TICKET ===",
    ...(instance ? [`Instância Zendesk: ${instance} (${instance}.zendesk.com)`] : []),
    ...(clientInstance ? [`Instância do cliente (vinculada à organização dele): ${clientInstance} (${clientInstance}.zendesk.com)`] : []),
    `#${t.id} · ${t.subject}`,
    `Status: ${t.statusLabel} · Prioridade: ${priorityOf(t.priority).label}`,
    `Solicitante: ${t.requesterName}${t.organizationName ? ` (${t.organizationName})` : ""}`,
    ...(t.brandId != null || t.channel ? [`Marca (id): ${t.brandId ?? "—"} · Canal de origem: ${t.channel ?? "—"}`] : []),
    `Criado em ${fmt(t.createdAt)} · Atualizado ${relativeTime(t.updatedAt, now)}`,
    "",
    "=== SLA ===",
    slaLine("Primeira resposta", sla.first),
    slaLine("Próxima resposta", sla.next),
    slaLine("Resolução", sla.resolution),
    "",
    "=== ADERÊNCIA ===",
    `${days} dia(s) sem atualizar.`,
    `Última resposta pública do agente: ${relativeTime(d.lastPublicAgentReplyAt, now)}`,
    `Última mensagem do cliente: ${relativeTime(d.lastRequesterCommentAt, now)}`,
    waiting ? "O cliente está aguardando a nossa resposta." : "Não há mensagem do cliente pendente de resposta.",
    "",
    "=== MINHAS NOTAS (fatos confirmados por mim) ===",
    ...(notes.length ? notes.map((n) => `- [${KIND_LABEL[n.kind]}] ${n.body}`) : ["(nenhuma nota)"]),
    "",
    `=== HISTÓRICO (últimos ${d.comments.length} comentários, do mais antigo ao mais recente) ===`,
    ...(d.comments.length
      ? d.comments.map(
          (c) =>
            `[${c.isPublic ? "Público" : "Nota interna"} · ${ROLE_LABEL[c.authorRole]}] ${c.authorName} (${fmt(c.createdAt)}):\n${c.body || "(sem texto)"}`,
        )
      : ["(sem comentários)"]),
  ];
  return parts.join("\n");
}

/** Texto que o usuário cola no claude.ai: instrução + contexto. A resposta só vai ao cliente se ele aprovar o envio. */
export function buildClaudePrompt(
  task: ClaudeTask, d: TicketDetailResponse, now: number, rules: AdherenceRules, clientInstance?: string | null,
): string {
  const instance = instanceOf(d.ticket.url);
  const connector = instance
    ? `\n\nSe usar as ferramentas do Zendesk Companion para este caso, passe connection "${instance}" e ticketId "${d.ticket.id}".`
    : "";
  return `${INSTRUCTIONS[task]}${connector}\n\n${buildTicketContext(d, now, rules, clientInstance)}`;
}
