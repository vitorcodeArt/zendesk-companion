"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { actionMessage, diffRows, hiddenKeys, type Block } from "@/lib/admin/rules/blocks";
import { describeAction, describeCondition } from "@/lib/admin/rules/describe";
import { getActions, getConditions, hasActions, hasConditions, type Row } from "@/lib/admin/rules/model";
import { toWriteShape } from "@/lib/admin/rules/shape";
import { actionErrors } from "@/lib/admin/rules/validate";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { DiffView } from "./diff-view";
import { useRuleData, type RuleData } from "./use-rules";

type Json = Record<string, unknown>;
type Props = { resource: string; before: Json | null; after: Json | null; beforeLabel?: string; afterLabel?: string };

/** Uma mudança, em blocos (como no construtor) ou em JSON. Recursos que não são regra só têm o JSON. */
export function ChangeView({ resource, before, after, beforeLabel, afterLabel }: Props) {
  const { connectionId } = useAdmin();
  const data = useRuleData(connectionId, resource);
  const [view, setView] = useState<"blocks" | "json">("blocks");
  const json = <DiffView before={before} after={after} beforeLabel={beforeLabel} afterLabel={afterLabel} />;
  if (!data.isRule || (!before && !after)) return json;
  return (
    <div className="space-y-2">
      {after && actionErrors(resource, after).map((e) => <p key={e} role="alert" className="rounded-lg bg-danger-bg p-3 text-sm break-words text-danger-fg">{e}</p>)}
      <div role="group" aria-label="Forma de ver a mudança" className="inline-flex gap-1 rounded-lg bg-surface-2 p-1">
        {([["blocks", "Blocos"], ["json", "JSON"]] as const).map(([value, label]) => (
          <button
            key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
            className={cn("min-h-9 rounded-md px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none", view === value ? "bg-surface shadow-sm" : "text-muted")}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "json" ? json : data.pending ? <Skeleton className="h-40 w-full" /> : <RuleBlocks resource={resource} before={before} after={after} data={data} />}
    </div>
  );
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const MARK = {
  same: { cls: "border-line bg-surface", label: null },
  added: { cls: "border-success-fg bg-success-bg text-success-fg", label: "Entra" },
  removed: { cls: "border-danger-fg bg-danger-bg text-danger-fg", label: "Sai" },
} as const;

function Section({ title, blocks, text, message }: { title: string; blocks: Block[]; text: (row: Row) => string; message?: (row: Row) => string | null }) {
  if (!blocks.length) return null;
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-semibold text-muted">{title}</h3>
      <ul className="space-y-1.5">
        {blocks.map(({ row, status }, i) => {
          const body = message?.(row);
          // a mensagem aparece inteira embaixo; no título fica só o verbo
          const head = body ? text(row).replace(/^(comentar|responder ao cliente) .*$/, "$1") : text(row);
          return (
            <li key={i} className={cn("rounded-lg border px-3 py-2 text-sm break-words", MARK[status].cls)}>
              {MARK[status].label && <b className="mr-1.5 text-xs uppercase">{MARK[status].label}</b>}
              <span className={cn(status === "removed" && "line-through")}>{upperFirst(head)}</span>
              {body && <p className="mt-1.5 max-h-60 overflow-y-auto rounded-md bg-surface-2 p-2 break-words whitespace-pre-wrap text-text">{body}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RuleBlocks({ resource, data, ...raw }: { resource: string; before: Json | null; after: Json | null; data: RuleData }) {
  // o histórico guarda a fila no formato de leitura; as propostas, no de gravação
  const shape = (x: Json | null) => (x && resource === "queues" ? toWriteShape(resource, x) : x);
  const before = shape(raw.before);
  const after = shape(raw.after);
  const item = (after ?? before)!;
  const defs = data.definitions;
  const conditions = (x: Json | null, group: "all" | "any") => (x ? getConditions(x, resource)[group] : null);
  const category = (id: unknown) => String(data.categories.find((c) => String(c.id) === String(id))?.name ?? id);

  const groupNames = (ids: unknown) => (Array.isArray(ids) ? ids : []).map((id) => data.groups.find((g) => String(g.value) === String(id))?.title ?? String(id)).join(", ");
  const queueFacts: [string, (x: Json) => string][] = resource !== "queues" ? [] : [
    ["Prioridade", (x) => (x.priority === undefined || x.priority === null ? "" : String(x.priority))],
    ["Grupos principais", (x) => groupNames(x.primary_groups_id)],
    ["Grupos secundários", (x) => groupNames(x.secondary_groups_id)],
  ];

  const facts: [string, (x: Json) => string][] = [
    ["Nome", (x) => String(x.title ?? x.name ?? "")],
    ["Descrição", (x) => String(x.description ?? "")],
    ["Situação", (x) => (x.active === false ? "Inativa" : x.active === true ? "Ativa" : "")],
    ["Categoria", (x) => (x.category_id ? category(x.category_id) : "")],
    ["Posição", (x) => (x.position === undefined || x.position === null ? "" : String(x.position))],
    ...queueFacts,
  ];
  const hidden = hiddenKeys(before, after);
  const rows = hasConditions(resource) ? { all: diffRows(conditions(before, "all"), conditions(after, "all")), any: diffRows(conditions(before, "any"), conditions(after, "any")) } : null;
  const actions = hasActions(resource) ? diffRows(before ? getActions(before) : null, after ? getActions(after) : null) : [];

  return (
    <div className="space-y-3 rounded-lg border border-line p-3">
      {data.error && <p className="text-xs text-warning-fg">Não foi possível buscar os nomes na Zendesk; alguns valores aparecem como IDs.</p>}
      <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {facts.map(([label, read]) => {
          const now = read(item);
          const old = before && after ? read(before) : now;
          if (!now && !old) return null;
          return (
            <div key={label} className="sm:contents">
              <dt className="text-xs font-semibold text-muted">{label}</dt>
              <dd className="break-words">
                {old !== now && <><s className="text-danger-fg">{old || "vazio"}</s> → </>}
                <span className={cn(old !== now && "font-semibold text-success-fg")}>{now || "vazio"}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {rows && (
        <>
          <Section title="Quando TODAS estas condições forem verdadeiras" blocks={rows.all} text={(r) => describeCondition(r, defs?.all)} />
          <Section title={rows.all.length ? "E PELO MENOS UMA destas" : "Quando PELO MENOS UMA destas for verdadeira"} blocks={rows.any} text={(r) => describeCondition(r, defs?.any)} />
        </>
      )}
      <Section title={resource === "macros" ? "Ao aplicar" : "Então"} blocks={actions} text={(r) => describeAction(r, defs?.actions)} message={actionMessage} />
      {hidden.length > 0 && <p className="text-xs text-muted">Também {before && after ? "mudam" : "há"} campos que só aparecem no JSON: {hidden.join(", ")}.</p>}
    </div>
  );
}
