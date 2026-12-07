import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "@/lib/dashboard/derive";
import type { TicketDetailResponse } from "@/lib/dashboard/types";
import { buildClaudePrompt } from "../prompt";

const NOW = new Date("2026-12-04T12:00:00Z").getTime();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const D = 86_400_000;

const detail: TicketDetailResponse = {
  ticket: {
    key: "c:1", id: 48213, subject: "Erro ao emitir boleto", status: "open", statusKey: "cs:7", statusLabel: "Em análise",
    priority: "urgent", requesterName: "Mariana Costa", requesterEmail: null, organizationId: null, brandId: null, channel: null, organizationName: "Loja Aurora",
    description: "", tags: [], createdAt: iso(-10 * D), updatedAt: iso(-5 * D), slaBreachAt: null, slaPaused: false, url: "",
  },
  slaMetrics: [
    { metric: "first_reply_time", stage: "achieved", breachAt: null },
    { metric: "next_reply_time", stage: "active", breachAt: iso(-40 * 60_000) },
  ],
  comments: [
    { id: 1, authorName: "Mariana Costa", authorRole: "requester", isPublic: true, createdAt: iso(-2 * D), body: "Ainda sem boleto, tem previsão?" },
    { id: 2, authorName: "Vitor", authorRole: "agent", isPublic: false, createdAt: iso(-1 * D), body: "Escalei para Pagamentos." },
  ],
  lastPublicAgentReplyAt: iso(-5 * D),
  lastRequesterCommentAt: iso(-2 * D),
  lastRequesterComment: { body: "Ainda sem boleto, tem previsão?", createdAt: iso(-2 * D) },
  drafts: [],
  notes: [
    { id: "n2", kind: "STEP", body: "Escalado para Pagamentos", createdAt: iso(-3600_000), updatedAt: iso(-3600_000) },
    { id: "n1", kind: "SOLUTION", body: "Credenciais do gateway revalidadas", createdAt: iso(-7200_000), updatedAt: iso(-7200_000) },
  ],
  fetchedAt: iso(0),
};

describe("buildClaudePrompt", () => {
  it("diz de qual instância é o ticket", () => {
    const d = { ...detail, ticket: { ...detail.ticket, url: "https://vulcabrs.zendesk.com/agent/tickets/48213" } };
    const p = buildClaudePrompt("draft", d, NOW, DEFAULT_RULES);
    expect(p).toContain("Instância Zendesk: vulcabrs (vulcabrs.zendesk.com)");
    expect(p).toContain('connection "vulcabrs" e ticketId "48213"');
  });
  it("rascunho: instrução de resposta pública + contexto completo", () => {
    const p = buildClaudePrompt("draft", detail, NOW, DEFAULT_RULES);
    expect(p).toMatch(/RESPOSTA PÚBLICA/);
    expect(p).toContain("#48213 · Erro ao emitir boleto");
    expect(p).toContain("Status: Em análise · Prioridade: Urgente");
    expect(p).toContain("Mariana Costa (Loja Aurora)");
    expect(p).toContain("- Primeira resposta: Cumprido");
    expect(p).toContain("- Próxima resposta: Estourado há 40 min");
    expect(p).toContain("5 dia(s) sem atualizar");
    expect(p).toContain("O cliente está aguardando a nossa resposta.");
    expect(p).toContain("[Nota interna · Agente] Vitor");
    expect(p).toContain("[Público · Cliente] Mariana Costa");
  });
  it("notas em ordem cronológica (mais antiga primeiro)", () => {
    const p = buildClaudePrompt("summary", detail, NOW, DEFAULT_RULES);
    expect(p.indexOf("[Solução] Credenciais")).toBeLessThan(p.indexOf("[Passo] Escalado"));
    expect(p).toMatch(/Resuma o caso/);
  });
  it("próximo passo e estados vazios", () => {
    const empty = { ...detail, notes: [], comments: [], lastRequesterCommentAt: null, lastPublicAgentReplyAt: null, lastRequesterComment: null };
    const p = buildClaudePrompt("next", empty, NOW, DEFAULT_RULES);
    expect(p).toMatch(/próximos passos/);
    expect(p).toContain("(nenhuma nota)");
    expect(p).toContain("(sem comentários)");
    expect(p).toContain("Não há mensagem do cliente pendente");
  });
});
