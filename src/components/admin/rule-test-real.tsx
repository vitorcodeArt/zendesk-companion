"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { Definitions } from "@/lib/admin/rules/definitions";
import { describeAction, describeCondition, fieldName } from "@/lib/admin/rules/describe";
import type { Scenario } from "@/lib/admin/rules/simulate";
import { TEST_USER, planTest, type TestEvent } from "@/lib/admin/rules/test-plan";
import type { TestResult } from "@/lib/admin/trigger-test";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { Bubble } from "./rule-test-bubble";
import { control } from "./controls";
import { Modal } from "./overlay";
import { adminFetch, type Item } from "./use-admin";

type Props = { item: Item; scenario: Scenario; definitions?: Definitions; invalid: boolean };

/** Teste na instância: mostra o plano, pede confirmação e exibe o que a Zendesk fez. */
export function RealTest({ item, scenario, definitions, invalid }: Props) {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const qc = useQueryClient();
  const [skipExternal, setSkipExternal] = useState(true);
  const [keepTicket, setKeepTicket] = useState(false);
  const [updateBy, setUpdateBy] = useState<"customer" | "agent">("agent");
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
    try {
      setResult(await adminFetch<TestResult>(connectionId, "trigger-test", { method: "POST", body: { trigger: item, scenario, options: { skipExternal, updateBy, keepTicket } } }));
      void qc.invalidateQueries({ queryKey: ["admin", connectionId, "changes"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "O teste não pôde ser executado.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Usa o cenário preenchido na aba Simulação, mas grava de verdade em <b className="text-text">{subdomain}.zendesk.com</b>.</p>

      <ol className="list-inside list-decimal space-y-1 text-sm">
        <li>Cria uma cópia temporária do gatilho que só vale para a tag de teste. O original não muda.</li>
        <li>Cria um ticket de teste em nome de {TEST_USER.email}{scenario.update === "Change" ? " e depois o atualiza" : ""}.</li>
        <li>Lê o que aconteceu e apaga a cópia{keepTicket ? "" : " e o ticket"}.</li>
      </ol>

      <p className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
        <LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        Os outros gatilhos ativos da instância também rodam nesse ticket, com os e-mails e webhooks deles. Prefira uma sandbox.
      </p>

      {plan.removedConditions.length > 0 && (
        <Notice title="Ficam fora da cópia (um ticket criado pela API entra como “Web service”)">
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

      <div className="space-y-1">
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

      {readOnly && <p className="text-sm text-muted">Esta conexão está em somente leitura: o teste real está desligado.</p>}
      <Button disabled={busy || readOnly || invalid} onClick={() => setConfirming(true)}>{busy ? "Testando…" : "Rodar teste real"}</Button>
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      {result && <Result result={result} />}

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

function Result({ result }: { result: TestResult }) {
  const { subdomain } = useAdmin();
  const messages = result.events.filter((e) => e.kind !== "change");
  const changes = result.events.filter((e) => e.kind === "change");
  const others = [...new Set(result.events.filter((e) => e.rule && !e.fromCopy).map((e) => e.rule!))];
  const who = (e: TestEvent) => {
    const by = e.fromCopy ? "Gatilho testado" : (e.rule ?? "");
    if (e.kind === "email") return `E-mail · ${by}`;
    if (e.kind !== "message") return by;
    if (e.author === "rule") return `${e.public ? "Resposta" : "Nota interna"} · ${by}`;
    return e.author === "customer" ? "Cliente de teste" : e.public ? "Agente" : "Agente (nota interna)";
  };

  return (
    <section aria-label="Resultado do teste real" className="space-y-3">
      {result.error ? (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">O teste parou no meio: {result.error}</p>
      ) : (
        <p role="status" className={cn("rounded-lg p-3 text-sm font-semibold", result.fired ? "bg-success-bg text-success-fg" : "bg-danger-bg text-danger-fg")}>
          {result.fired ? "O gatilho disparou." : "O gatilho não disparou."}
        </p>
      )}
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
      {result.leftovers.length > 0 && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">Apague manualmente na Zendesk: {result.leftovers.join(", ")}.</p>}
      {result.ticketKept && result.ticketId && (
        <a href={`https://${subdomain}.zendesk.com/agent/tickets/${result.ticketId}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-sel-ring underline">
          Abrir o ticket de teste #{result.ticketId}
        </a>
      )}
    </section>
  );
}
