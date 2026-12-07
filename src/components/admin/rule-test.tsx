"use client";

import { useState } from "react";
import { LuCircleCheck, LuCircleHelp, LuCircleX, LuFlaskConical } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { FieldDef } from "@/lib/admin/rules/definitions";
import { describeAction, describeCondition, fieldName, valueText } from "@/lib/admin/rules/describe";
import { getConditions } from "@/lib/admin/rules/model";
import { actionErrors } from "@/lib/admin/rules/validate";
import {
  CHANGE_OPERATORS, SCENARIO_FIELDS, factKey, simulateActions, simulateRule,
  type CheckedRow, type Reply, type Scenario, type Verdict,
} from "@/lib/admin/rules/simulate";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import { Modal } from "./overlay";
import { Bubble } from "./rule-test-bubble";
import { RealTest } from "./rule-test-real";
import { adminFetch, type Item } from "./use-admin";
import { useRuleData } from "./use-rules";

export const canTestRule = (resource: string) => resource === "triggers" || resource === "automations";

export function RuleTestButton({ resource, item }: { resource: string; item: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <LuFlaskConical aria-hidden className="size-4" /> Testar
      </Button>
      {open && <RuleTest resource={resource} item={item} onClose={() => setOpen(false)} />}
    </>
  );
}

const FIRST_MESSAGE = "Olá, preciso de ajuda.";

const start = (resource: string): Scenario => ({
  update: resource === "automations" ? "Change" : "Create",
  facts: { subject: "Preciso de ajuda", requester_name: "Cliente Teste", requester_role: "end-user" },
  previous: {},
  message: resource === "automations" ? "" : FIRST_MESSAGE,
  messagePublic: true,
});

function RuleTest({ resource, item, onClose }: { resource: string; item: Item; onClose: () => void }) {
  const [scenario, setScenario] = useState(() => start(resource));
  const [tab, setTab] = useState<"sim" | "real">("sim");
  const data = useRuleData(useAdmin().connectionId, resource);
  const name = String(item.title ?? "regra sem nome");
  const invalid = actionErrors(resource, item);
  return (
    <Modal title={`Testar: ${name}`} onClose={onClose} wide footer={<Button variant="outline" onClick={onClose}>Fechar</Button>}>
      {invalid.map((e) => <p key={e} role="alert" className="mb-4 rounded-lg bg-danger-bg p-3 text-sm break-words text-danger-fg">{e}</p>)}
      {resource === "triggers" && (
        <div role="tablist" aria-label="Tipo de teste" className="mb-4 flex gap-1 border-b border-line">
          {([["sim", "Simulação"], ["real", "Teste real"]] as const).map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("-mb-px min-h-11 border-b-2 px-3 text-sm focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none", tab === id ? "border-primary font-semibold" : "border-transparent text-muted")}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {data.pending ? (
        <Skeleton className="h-64 w-full" />
      ) : tab === "real" ? (
        <RealTest item={item} scenario={scenario} definitions={data.definitions} invalid={invalid.length > 0} />
      ) : (
        <Simulation resource={resource} item={item} scenario={scenario} onChange={setScenario} conditionDefs={data.definitions?.all} anyDefs={data.definitions?.any} actionDefs={data.definitions?.actions} />
      )}
    </Modal>
  );
}

type SimProps = {
  resource: string; item: Item; scenario: Scenario; onChange: (s: Scenario) => void;
  conditionDefs?: FieldDef[]; anyDefs?: FieldDef[]; actionDefs?: FieldDef[];
};

function Simulation({ resource, item, scenario, onChange, conditionDefs, anyDefs, actionDefs }: SimProps) {
  const result = simulateRule(item, resource, scenario);
  const { replies, changes } = simulateActions(item, scenario);
  const defs = [...(conditionDefs ?? []), ...(anyDefs ?? [])];
  const defOf = (field: string) => defs.find((d) => d.field === field);

  const rows = getConditions(item, resource);
  const conditions = [...rows.all, ...rows.any];
  // um campo de formulário para cada coisa que as condições olham
  const fields = [...new Set(conditions.map((r) => String(r.field)).filter((f) => !SCENARIO_FIELDS.includes(f)))];
  const needsBefore = new Set(conditions.filter((r) => CHANGE_OPERATORS.includes(String(r.operator))).map((r) => String(r.field)));
  const set = (patch: Partial<Scenario>) => onChange({ ...scenario, ...patch });
  const setIn = (bag: "facts" | "previous", key: string, value: string | undefined) => {
    const next = { ...scenario[bag] };
    if (value === undefined) delete next[key];
    else next[key] = value;
    set({ [bag]: next });
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">
        Simulação: nada é gravado nem enviado.
        {resource === "automations" && " A Zendesk roda automações de hora em hora e não permite forçar, então este é o teste possível."}
      </p>

      <section className="space-y-3">
        <h3 className="text-sm font-bold">Cenário</h3>
        <TicketPrefill onLoad={(t) => set({ ...t, previous: {} })} />
        {resource === "triggers" && (
          <div className="flex flex-wrap gap-4 text-sm">
            {([["Create", "O cliente abre um ticket"], ["Change", "O ticket é atualizado"]] as const).map(([value, label]) => (
              <label key={value} className="flex min-h-9 items-center gap-2">
                <input type="radio" name="update" className="size-4 accent-[#4C5FD5]" checked={scenario.update === value} // numa atualização, a fala de abertura do cliente não faz sentido como comentário
                  onChange={() => set({ update: value, message: value === "Change" && scenario.message === FIRST_MESSAGE ? "" : value === "Create" && !scenario.message ? FIRST_MESSAGE : scenario.message })} /> {label}
              </label>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Assunto" value={scenario.facts.subject ?? ""} onChange={(v) => setIn("facts", "subject", v)} />
          <Input label="Nome do cliente" value={scenario.facts.requester_name ?? ""} onChange={(v) => setIn("facts", "requester_name", v)} />
          {fields.filter((f) => factKey(f) !== "subject").map((field) => {
            const key = factKey(field);
            const def = key === field ? defOf(field) : undefined;
            const label = fieldName(key, def);
            return (
              <div key={field} className="space-y-2">
                {needsBefore.has(field) && scenario.update === "Change" && (
                  <FactInput label={`${label} (antes)`} field={field} def={def} value={scenario.previous[key]} onChange={(v) => setIn("previous", key, v)} />
                )}
                <FactInput label={needsBefore.has(field) && scenario.update === "Change" ? `${label} (depois)` : label} field={field} def={def} value={scenario.facts[key]} onChange={(v) => setIn("facts", key, v)} />
              </div>
            );
          })}
        </div>
        <label className="block space-y-1 text-xs text-muted">
          Mensagem que acompanha
          <textarea className={cn(control, "py-2")} rows={3} value={scenario.message} onChange={(e) => set({ message: e.target.value })} />
        </label>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[#4C5FD5]" checked={scenario.messagePublic} onChange={(e) => set({ messagePublic: e.target.checked })} /> Comentário público
        </label>
      </section>

      <VerdictBanner verdict={result.verdict} inactive={item.active === false} />

      <section className="space-y-2">
        <Checks title="Todas precisam passar" rows={result.all} text={(r) => describeCondition(r.row, conditionDefs)} />
        <Checks title="Pelo menos uma precisa passar" rows={result.any} text={(r) => describeCondition(r.row, anyDefs)} />
      </section>

      <section className="space-y-2" aria-label="Conversa simulada">
        <h3 className="text-sm font-bold">{result.verdict === "fires" ? "Como ficaria a conversa" : "O que aconteceria se disparasse"}</h3>
        <div className={cn("space-y-2 rounded-xl border border-line bg-surface-2 p-3", result.verdict === "no" && "opacity-60")}>
          {scenario.message.trim() && <Bubble who={scenario.facts.requester_name || "Cliente"} body={scenario.message} side="left" />}
          {replies.map((r, i) => <Bubble key={i} who={replyTitle(r, actionDefs)} body={r.body} subject={r.subject} side="right" kind={r.kind} />)}
          {!replies.length && <p className="text-sm text-muted">Esta regra não envia mensagem.</p>}
        </div>
        {changes.length > 0 && (
          <ul className="list-inside list-disc text-sm">
            {changes.map((row, i) => <li key={i} className="break-words">{describeAction(row, actionDefs)}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

function replyTitle(r: Reply, defs?: FieldDef[]) {
  if (r.kind === "public") return "Resposta automática ao cliente";
  if (r.kind === "internal") return "Nota interna";
  const field = r.kind === "webhook" ? "notification_webhook" : "notification_user";
  const to = r.to ? valueText(field, r.to, defs?.find((d) => d.field === field)) : "";
  return r.kind === "webhook" ? `Chamada ao webhook ${to}` : `E-mail para ${to}`;
}

const VERDICTS: Record<Verdict, { text: string; cls: string }> = {
  fires: { text: "Dispararia neste cenário.", cls: "bg-success-bg text-success-fg" },
  no: { text: "Não dispararia neste cenário.", cls: "bg-danger-bg text-danger-fg" },
  unknown: { text: "Faltam informações para decidir. Preencha os campos marcados com “?”.", cls: "bg-warning-bg text-warning-fg" },
};

function VerdictBanner({ verdict, inactive }: { verdict: Verdict; inactive: boolean }) {
  return (
    <p role="status" className={cn("rounded-lg p-3 text-sm font-semibold", VERDICTS[verdict].cls)}>
      {VERDICTS[verdict].text}
      {inactive && " Atenção: a regra está inativa, então na Zendesk ela não roda."}
    </p>
  );
}

const OUTCOMES = {
  pass: { Icon: LuCircleCheck, label: "Passa", cls: "text-success-fg" },
  fail: { Icon: LuCircleX, label: "Não passa", cls: "text-danger-fg" },
  unknown: { Icon: LuCircleHelp, label: "?", cls: "text-warning-fg" },
} as const;

function Checks({ title, rows, text }: { title: string; rows: CheckedRow[]; text: (r: CheckedRow) => string }) {
  if (!rows.length) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold text-muted">{title}</h4>
      <ul className="space-y-1">
        {rows.map((r, i) => {
          const { Icon, label, cls } = OUTCOMES[r.outcome];
          return (
            <li key={i} className="flex items-start gap-2 text-sm">
              <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", cls)} />
              <span className="sr-only">{label}:</span>
              <span className="min-w-0 break-words first-letter:uppercase">{text(r)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Input({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1 text-xs text-muted">
      {label}
      <input className={control} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const UNSET = "__unset__";

/** Lista quando a Zendesk informa os valores possíveis; texto livre no resto. */
function FactInput({ label, field, def, value, onChange }: { label: string; field: string; def?: FieldDef; value: string | undefined; onChange: (v: string | undefined) => void }) {
  const options = field === "current_tags" ? undefined : def?.values?.filter((o) => String(o.value) !== "");
  if (!options?.length) return <Input label={field === "current_tags" ? "Tags (separadas por espaço)" : label} value={value ?? ""} onChange={onChange} />;
  const known = value === undefined || value === "" || options.some((o) => String(o.value) === value);
  return (
    <label className="block space-y-1 text-xs text-muted">
      {label}
      <select className={control} value={value ?? UNSET} onChange={(e) => onChange(e.target.value === UNSET ? undefined : e.target.value)}>
        <option value={UNSET}>— não informado —</option>
        <option value="">(vazio)</option>
        {!known && <option value={value}>{value}</option>}
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{valueText(field, o.value, def)}</option>)}
      </select>
    </label>
  );
}

function TicketPrefill({ onLoad }: { onLoad: (t: Pick<Scenario, "facts" | "message" | "messagePublic">) => void }) {
  const { connectionId } = useAdmin();
  const [ticket, setTicket] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string; loaded?: string }>({});

  async function load(e: React.FormEvent) {
    e.preventDefault();
    const id = ticket.replace(/^#/, "").trim();
    setState({ busy: true });
    try {
      onLoad(await adminFetch(connectionId, `simulate?ticket=${encodeURIComponent(id)}`));
      setState({ loaded: id });
    } catch (err) {
      setState({ error: err instanceof Error ? err.message : "Não foi possível ler o ticket." });
    }
  }

  return (
    <form onSubmit={load} className="space-y-1">
      <div className="flex gap-2">
        <input aria-label="Preencher com um ticket existente" placeholder="Preencher com o ticket nº…" inputMode="numeric" className={control} value={ticket} onChange={(e) => setTicket(e.target.value)} />
        <Button type="submit" variant="outline" disabled={!ticket.trim() || state.busy}>{state.busy ? "Lendo…" : "Preencher"}</Button>
      </div>
      {state.error && <p role="alert" className="text-xs text-danger-fg">{state.error}</p>}
      {state.loaded && <p role="status" className="text-xs text-muted">Preenchido com o ticket #{state.loaded}.</p>}
    </form>
  );
}
