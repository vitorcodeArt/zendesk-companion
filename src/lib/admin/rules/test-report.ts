/** Diagnóstico do teste ao vivo: por que disparou (ou não) e um texto para compartilhar. Funções puras. */
import type { FieldDef } from "./definitions";
import { describeAction, describeCondition } from "./describe";
import { getActions, type Row } from "./model";
import { factsFromTicket, simulateRule, type Outcome, type Scenario } from "./simulate";
import type { TestEvent } from "./test-plan";

type Json = Record<string, unknown>;

export type SentTest = { trigger: Json; create: Json; update: Json | null; removedConditions: Row[]; skippedActions: Row[] };

/**
 * Compara as condições da cópia com o ticket que a Zendesk realmente guardou.
 * "Usuário atual" é quem fez a requisição: o app grava com a sua conta, de agente.
 */
export function diagnose(sent: SentTest, ticket: Json, scenario: Scenario) {
  const real = factsFromTicket({ ticket });
  const facts: Record<string, string> = { ...real.facts, role: "agent", current_via_id: real.facts.current_via_id ?? "5", via_id: real.facts.via_id ?? "5" };
  const previous = { ...scenario.previous };
  return simulateRule(sent.trigger, "triggers", { ...scenario, facts, previous });
}

const MARK: Record<Outcome, string> = { pass: "OK   ", fail: "FALHA", unknown: "?    " };
const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Corpos de webhook podem carregar chaves: não vão no relatório. */
const safeAction = (a: Row): Row => (a.field === "notification_webhook" || a.field === "notification_target" ? { field: a.field, value: "(omitido)" } : a);

export type ReportInput = {
  title: string;
  subdomain: string;
  fired: boolean;
  error: string | null;
  scenario: Scenario;
  sent: SentTest;
  ticket: Json | null;
  events: TestEvent[];
  steps: { label: string; status?: string; detail?: string }[];
  defs?: { all: FieldDef[]; any: FieldDef[]; actions: FieldDef[] };
};

export function buildReport(r: ReportInput): string {
  const out = [
    "# Relatório do teste de gatilho",
    `Instância: ${r.subdomain} · Gatilho: ${r.title}`,
    `Resultado: ${r.error ? `parou com erro: ${r.error}` : r.fired ? "disparou" : "NÃO disparou"}`,
    "",
  ];
  if (r.ticket) {
    const d = diagnose(r.sent, r.ticket, r.scenario);
    const line = (group: string, defs?: FieldDef[]) => (c: { row: Row; outcome: Outcome }) => `- [${MARK[c.outcome]}] (${group}) ${describeCondition(c.row, defs)} — ${JSON.stringify(c.row)}`;
    out.push("## Condições da cópia comparadas com o ticket de teste (estimativa do app)", ...d.all.map(line("todas", r.defs?.all)), ...d.any.map(line("basta uma", r.defs?.any)), "");
  }
  if (r.sent.removedConditions.length) out.push("## Condições retiradas da cópia (não testadas)", ...r.sent.removedConditions.map((c) => `- ${JSON.stringify(c)}`), "");
  out.push("## Ações da cópia", ...getActions(r.sent.trigger).map((a) => `- ${describeAction(safeAction(a), r.defs?.actions)} — ${clip(JSON.stringify(safeAction(a)))}`), "");
  if (r.sent.skippedActions.length) out.push("## Ações não executadas", ...r.sent.skippedActions.map((a) => `- ${String(a.field)}`), "");
  out.push("## Enviado à Zendesk", `Criação: ${JSON.stringify(r.sent.create)}`, `Atualização: ${JSON.stringify(r.sent.update)}`, "");
  if (r.ticket) out.push("## Ticket depois do teste", JSON.stringify(r.ticket), "");
  out.push("## Passos", ...r.steps.map((s) => `- ${s.label}: ${s.status ?? "não rodou"}${s.detail ? ` (${s.detail})` : ""}`), "");
  out.push(
    "## Eventos do ticket",
    ...(r.events.length
      ? r.events.map((e) => {
          const by = e.rule ? `regra “${e.rule}”${e.fromCopy ? " [cópia testada]" : ""}` : e.kind === "message" ? e.author : "sistema";
          if (e.kind === "change") return `- mudança por ${by}: ${e.field} = ${e.value}`;
          if (e.kind === "email") return `- e-mail por ${by}: ${e.subject}`;
          return `- ${e.public ? "comentário" : "nota interna"} de ${by}: ${clip(e.body)}`;
        })
      : ["(nenhum)"]),
  );
  return out.join("\n");
}
