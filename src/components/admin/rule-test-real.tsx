"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuCircle, LuCircleCheck, LuCircleX, LuCopy, LuLoaderCircle, LuPlay, LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { Definitions } from "@/lib/admin/rules/definitions";
import { describeAction, describeCondition, fieldName } from "@/lib/admin/rules/describe";
import type { Scenario } from "@/lib/admin/rules/simulate";
import { TEST_USER, planTest, type TestEvent } from "@/lib/admin/rules/test-plan";
import type { Progress, StepId, TestResult } from "@/lib/admin/trigger-test";
import { updateAuthor } from "@/lib/admin/rules/auto-scenario";
import { buildReport, diagnose } from "@/lib/admin/rules/test-report";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { Bubble } from "./rule-test-bubble";
import { control } from "./controls";
import { Checks } from "./rule-test-checks";
import { Modal } from "./overlay";
import type { Item } from "./use-admin";

type Props = { item: Item; scenario: Scenario; definitions?: Definitions; invalid: boolean };

type Line = Progress | { type: "result"; result: TestResult } | { type: "error"; error: string };
type Steps = Partial<Record<StepId, { status: "running" | "done" | "failed"; detail?: string }>>;

/** Lê a resposta linha a linha, na ordem em que o servidor vai fazendo as coisas. */
async function stream(url: string, body: unknown, onLine: (line: Line) => void) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Falha na requisição.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line) onLine(JSON.parse(line) as Line);
  }
}

/** Teste ao vivo na instância: um clique, confirmação, e cada requisição aparece enquanto acontece. */
export function RealTest({ item, scenario, definitions, invalid }: Props) {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  const [skipExternal, setSkipExternal] = useState(true);
  const [keepTicket, setKeepTicket] = useState(false);
  const [updateBy, setUpdateBy] = useState(() => updateAuthor(item));
  const [steps, setSteps] = useState<Steps>({});
  const [events, setEvents] = useState<TestEvent[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);

  const plan = planTest(item, scenario, "zc_teste_…", { skipExternal, updateBy });
  const defs = definitions ? [...definitions.all, ...definitions.any] : [];

  async function run() {
    setConfirming(false);
    setBusy(true);
    setError(null);
    setResult(null);
    setSteps({});
    setEvents([]);
    try {
      await stream(`/api/admin/${connectionId}/trigger-test`, { trigger: item, scenario, options: { skipExternal, updateBy, keepTicket } }, (line) => {
        if (line.type === "step") setSteps((all) => ({ ...all, [line.id]: { status: line.status, detail: line.detail } }));
        else if (line.type === "events") setEvents(line.events);
        else if (line.type === "result") setResult(line.result);
        else setError(line.error);
      });
      void qc.invalidateQueries({ queryKey: ["admin", connectionId, "changes"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "O teste não pôde ser executado.");
    } finally {
      setBusy(false);
    }
  }

  const list: [StepId, string, string][] = [
    ["user", "Cliente de teste", "GET /users/search"],
    ["copy", "Cópia temporária do gatilho", "POST /triggers"],
    ["create", "O cliente abre o ticket", "POST /tickets"],
    ...(plan.update ? [["update", updateBy === "customer" ? "O cliente atualiza o ticket" : "Um agente atualiza o ticket", "PUT /tickets/{id}"] as [StepId, string, string]] : []),
    ["read", "O que a Zendesk fez", "GET /tickets/{id}/audits"],
    ["cleanup", "Limpeza", "DELETE"],
  ];
  const started = busy || Object.keys(steps).length > 0;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        O cenário é montado a partir das condições do gatilho (dá para ajustar na aba Simulação). O teste grava de verdade em <b className="text-text">{subdomain}.zendesk.com</b> numa cópia temporária: o original não muda.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy || readOnly || invalid} onClick={() => setConfirming(true)}>
          <LuPlay aria-hidden className="size-4" /> {busy ? "Testando…" : result ? "Rodar de novo" : "Rodar teste ao vivo"}
        </Button>
        {readOnly && <span className="text-sm text-muted">Esta conexão está em somente leitura.</span>}
      </div>

      <details className="rounded-lg border border-line px-3 py-1">
        <summary className="min-h-9 cursor-pointer text-sm font-semibold leading-9">O que muda no teste e opções</summary>
        <div className="space-y-3 pb-2">
          {plan.removedConditions.length > 0 && (
            <Notice title="Ficam fora da cópia e não são testadas (pela API o canal é “Web service” e o usuário atual é você)">
              {plan.removedConditions.map((r, i) => <li key={i}>{describeCondition(r, defs)}</li>)}
            </Notice>
          )}
          {plan.notReproduced.length > 0 && (
            <Notice title="O ticket de teste não reproduz estas condições, então a cópia pode não disparar">
              {plan.notReproduced.map((f) => <li key={f}>{fieldName(f, defs.find((d) => d.field === f))}</li>)}
            </Notice>
          )}
          {plan.skippedActions.length > 0 && (
            <Notice title="Ações que não serão executadas">
              {plan.skippedActions.map((r, i) => <li key={i}>{describeAction(r, definitions?.actions)}</li>)}
            </Notice>
          )}
          <Check label="Não enviar e-mails e webhooks da cópia para fora (só ao cliente de teste)" checked={skipExternal} onChange={setSkipExternal} />
          <Check label="Manter o ticket de teste para ver na Zendesk" checked={keepTicket} onChange={setKeepTicket} />
          {scenario.update === "Change" && (
            <label className="block space-y-1 text-xs text-muted">
              Quem atualiza o ticket (e escreve a mensagem)
              <select className={control} value={updateBy} onChange={(e) => setUpdateBy(e.target.value as "customer" | "agent")}>
                <option value="agent">Um agente (você)</option>
                <option value="customer">O cliente de teste</option>
              </select>
            </label>
          )}
        </div>
      </details>

      <p className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
        <LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        Os outros gatilhos ativos da instância também rodam nesse ticket, com os e-mails e webhooks deles. Prefira uma sandbox.
        {item.id !== undefined && item.active !== false && " O gatilho original está ativo e pode responder antes da cópia; nesse caso a resposta aparece no nome dele."}
      </p>

      {started && (
        <ol aria-label="Passos do teste" aria-live="polite" className="space-y-2">
          {list.map(([id, label, request]) => <Step key={id} label={label} request={request} {...steps[id]} />)}
        </ol>
      )}
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      {(events.length > 0 || result) && <Result events={events} result={result} />}
      {result && (
        <Diagnosis
          result={result} scenario={scenario} definitions={definitions} title={String(item.title ?? "")}
          steps={list.map(([id, label]) => ({ label, ...steps[id] }))}
        />
      )}

      {confirming && (
        <Modal
          title="Confirmar teste real" onClose={() => setConfirming(false)}
          footer={<><Button variant="outline" onClick={() => setConfirming(false)}>Cancelar</Button><Button onClick={run}>Gravar e testar</Button></>}
        >
          <p className="text-sm">
            Em <b>{subdomain}.zendesk.com</b> serão criados um gatilho temporário e um ticket de teste{plan.update ? ", que depois é atualizado" : ""}. Se {TEST_USER.email} ainda não existir, o usuário também é criado e permanece na instância.
          </p>
        </Modal>
      )}
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 rounded-lg bg-surface-2 p-3 text-sm">
      <p className="font-semibold">{title}:</p>
      <ul className="list-inside list-disc break-words">{children}</ul>
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-[#4C5FD5]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

const STEP_ICONS = {
  idle: { Icon: LuCircle, cls: "text-muted", label: "Aguardando" },
  running: { Icon: LuLoaderCircle, cls: "animate-spin text-sel-ring motion-reduce:animate-none", label: "Em andamento" },
  done: { Icon: LuCircleCheck, cls: "text-success-fg", label: "Concluído" },
  failed: { Icon: LuCircleX, cls: "text-danger-fg", label: "Falhou" },
} as const;

function Step({ label, request, status, detail }: { label: string; request: string; status?: "running" | "done" | "failed"; detail?: string }) {
  const { Icon, cls, label: state } = STEP_ICONS[status ?? "idle"];
  return (
    <li className={cn("flex items-start gap-2 text-sm", !status && "opacity-60")}>
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", cls)} />
      <span className="min-w-0">
        <span className="sr-only">{state}: </span>
        <b className="font-semibold">{label}</b> <code className="text-xs text-muted">{request}</code>
        {detail && <span className={cn("block text-xs break-words", status === "failed" ? "text-danger-fg" : "text-muted")}>{detail}</span>}
      </span>
    </li>
  );
}

/** A conversa vai aparecendo conforme o ticket muda; o veredito chega no fim. */
function Result({ events, result }: { events: TestEvent[]; result: TestResult | null }) {
  const { subdomain } = useAdmin();
  const messages = events.filter((e) => e.kind !== "change");
  const changes = events.filter((e) => e.kind === "change");
  const others = [...new Set(events.filter((e) => e.rule && !e.fromCopy).map((e) => e.rule!))];
  const who = (e: TestEvent) => {
    const by = e.fromCopy ? "Gatilho testado" : (e.rule ?? "");
    if (e.kind === "email") return `E-mail · ${by}`;
    if (e.kind !== "message") return by;
    if (e.author === "rule") return `${e.public ? "Resposta" : "Nota interna"} · ${by}`;
    return e.author === "customer" ? "Cliente de teste" : e.public ? "Agente" : "Agente (nota interna)";
  };

  return (
    <section aria-label="Resultado do teste real" className="space-y-3">
      {result && (result.error ? (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">O teste parou no meio: {result.error}</p>
      ) : (
        <p role="status" className={cn("rounded-lg p-3 text-sm font-semibold", result.fired ? "bg-success-bg text-success-fg" : "bg-danger-bg text-danger-fg")}>
          {result.fired ? "O gatilho disparou." : "O gatilho não disparou."}
        </p>
      ))}
      {messages.length > 0 && (
        <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
          {messages.map((e, i) =>
            e.kind === "message" ? (
              <Bubble key={i} who={who(e)} body={e.body} side={e.author === "customer" ? "left" : "right"} kind={e.public ? "public" : "internal"} />
            ) : (
              <Bubble key={i} who={who(e)} body={e.body} subject={e.subject} side="right" kind="email" />
            ),
          )}
        </div>
      )}
      {changes.length > 0 && (
        <ul className="list-inside list-disc text-sm break-words">
          {changes.map((e, i) => e.kind === "change" && <li key={i}>{who(e)}: {fieldName(e.field)} → {e.value || "vazio"}</li>)}
        </ul>
      )}
      {others.length > 0 && <p className="text-sm text-muted">Outras regras que também rodaram: {others.join(", ")}.</p>}
      {result && result.leftovers.length > 0 && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">Apague manualmente na Zendesk: {result.leftovers.join(", ")}.</p>}
      {result?.ticketKept && result.ticketId && (
        <a href={`https://${subdomain}.zendesk.com/agent/tickets/${result.ticketId}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-sel-ring underline">
          Abrir o ticket de teste #{result.ticketId}
        </a>
      )}
    </section>
  );
}

/** Quando não dispara, mostra qual condição o ticket não cumpriu; o relatório serve para pedir ajuda. */
function Diagnosis({ result, scenario, definitions, title, steps }: {
  result: TestResult; scenario: Scenario; definitions?: Definitions; title: string; steps: { label: string; status?: string; detail?: string }[];
}) {
  const { subdomain } = useAdmin();
  const [copied, setCopied] = useState(false);
  const report = buildReport({ title, subdomain, scenario, steps, defs: definitions, fired: result.fired, error: result.error, sent: result.sent, ticket: result.ticket, events: result.events });
  const checks = !result.fired && result.ticket ? diagnose(result.sent, result.ticket, scenario) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-label="Diagnóstico" className="space-y-3">
      {checks && (
        <div className="space-y-2 rounded-lg border border-line p-3">
          <h3 className="text-sm font-bold">Por que pode não ter disparado</h3>
          <p className="text-xs text-muted">Condições da cópia comparadas com o ticket criado. É uma estimativa do app; a Zendesk não informa o motivo.</p>
          <Checks title="Todas precisam passar" rows={checks.all} text={(r) => describeCondition(r.row, definitions?.all)} />
          <Checks title="Pelo menos uma precisa passar" rows={checks.any} text={(r) => describeCondition(r.row, definitions?.any)} />
          {checks.verdict === "fires" && <p className="text-sm">Pelo app todas passam: a causa deve ser algo que ele não enxerga, como a ordem dos gatilhos.</p>}
        </div>
      )}
      <Button variant="outline" onClick={copy}>
        <LuCopy aria-hidden className="size-4" /> {copied ? "Relatório copiado" : "Copiar relatório"}
      </Button>
      <details>
        <summary className="cursor-pointer text-xs text-muted">Ver o texto do relatório</summary>
        <textarea readOnly aria-label="Relatório do teste" rows={12} value={report} className={cn(control, "mt-1 py-2 font-mono !text-xs")} />
      </details>
    </section>
  );
}
