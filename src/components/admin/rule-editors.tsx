"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { LuPlus, LuTrash2, LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { VIEW_COLUMNS, type Definitions, type Option } from "@/lib/admin/rules/definitions";
import { joinTitle, readRestriction, splitTitle, writeRestriction, type RestrictionMode } from "@/lib/admin/rules/macro";
import { getActions, getConditions, removeAt, replaceAt, setActions, setConditions } from "@/lib/admin/rules/model";
import { DAYS, fromDayInterval, intervalErrors, toDayInterval, type Interval } from "@/lib/admin/rules/schedule";
import { GROUP_SLA_METRICS, PRIORITIES, SLA_METRICS, getTarget, setTarget, type Metric } from "@/lib/admin/rules/sla";
import { actionErrors, validateAutomation } from "@/lib/admin/rules/validate";
import { describeRule } from "@/lib/admin/rules/describe";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import { RowList } from "./rule-builder";
import { adminFetch, type Item } from "./use-admin";
import type { RuleData } from "./use-rules";

export type EditorProps = {
  resource: string;
  draft: Item;
  onChange: (next: Item) => void;
  disabled: boolean;
  data: RuleData;
  /** id do item salvo (ausente ao criar). */
  itemId: string | null;
};

/** Campos do formulário genérico que o editor específico substitui. */
export const HANDLED_FIELDS: Record<string, string[]> = { macros: ["title"], schedules: ["time_zone"] };

/** Erros que impedem salvar (a aba JSON continua livre para corrigir). */
export function blockingErrors(resource: string, draft: Item): string[] {
  if (resource === "automations") return validateAutomation(draft).errors;
  if (resource === "triggers" || resource === "queues") return actionErrors(resource, draft);
  if (resource === "schedules") {
    const holidays = (draft.holidays ?? []) as { name?: string; start_date?: string; end_date?: string }[];
    const bad = holidays.some((h) => !h.name || !h.start_date || !h.end_date || h.end_date < h.start_date);
    return [...intervalErrors((draft.intervals ?? []) as Interval[]), ...(bad ? ["Preencha nome e datas válidas em todos os feriados."] : [])];
  }
  return [];
}

export function Conditions({ resource, draft, onChange, disabled, defs, anyGroup = true }: Pick<EditorProps, "resource" | "draft" | "onChange" | "disabled"> & { defs: Definitions; anyGroup?: boolean }) {
  const c = getConditions(draft, resource);
  return (
    <>
      <RowList legend="Atender TODAS" kind="condition" rows={c.all} defs={defs.all} disabled={disabled} onChange={(rows) => onChange(setConditions(draft, resource, "all", rows))} />
      {(anyGroup || c.any.length > 0) && (
        <RowList legend="Atender QUALQUER" kind="condition" rows={c.any} defs={defs.any.length ? defs.any : defs.all} disabled={disabled} onChange={(rows) => onChange(setConditions(draft, resource, "any", rows))} />
      )}
    </>
  );
}

function Actions({ draft, onChange, disabled, defs }: Pick<EditorProps, "draft" | "onChange" | "disabled"> & { defs: Definitions }) {
  return <RowList legend="Ações" kind="action" rows={getActions(draft)} defs={defs.actions} disabled={disabled} onChange={(rows) => onChange(setActions(draft, rows))} />;
}

function Restriction({ draft, onChange, disabled, groups }: Pick<EditorProps, "draft" | "onChange" | "disabled"> & { groups: Option[] }) {
  const { zendeskUserId } = useAdmin();
  const r = readRestriction(draft, zendeskUserId);
  const set = (mode: Exclude<RestrictionMode, "other">, groupIds = r.groupIds) => onChange(writeRestriction(draft, mode, { groupIds, myUserId: zendeskUserId }));
  const choices: [Exclude<RestrictionMode, "other">, string][] = [["all", "Todos os agentes"], ["groups", "Alguns grupos"], ...(zendeskUserId ? [["me", "Só eu"] as ["me", string]] : [])];
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Quem pode usar</legend>
      {choices.map(([mode, label]) => (
        <label key={mode} className="flex min-h-9 items-center gap-2 text-sm">
          <input type="radio" name="restriction" className="size-4 accent-[#4C5FD5]" disabled={disabled} checked={r.mode === mode} onChange={() => set(mode, mode === "groups" && !r.groupIds.length && groups[0] ? [Number(groups[0].value)] : r.groupIds)} />
          {label}
        </label>
      ))}
      {r.mode === "other" && <p className="text-xs text-muted">Restrito a outro usuário (mantido como está se você não mudar).</p>}
      {r.mode === "groups" && (
        <div className="max-h-40 overflow-y-auto rounded-lg border border-line p-2">
          {groups.map((g) => {
            const id = Number(g.value);
            return (
              <label key={id} className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox" className="size-4 accent-[#4C5FD5]" disabled={disabled} checked={r.groupIds.includes(id)}
                  onChange={(e) => set("groups", e.target.checked ? [...r.groupIds, id] : r.groupIds.filter((x) => x !== id))}
                />
                {g.title}
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

function MacroTitle({ draft, onChange, disabled }: Pick<EditorProps, "draft" | "onChange" | "disabled">) {
  const { category, name } = splitTitle(String(draft.title ?? ""));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-semibold">
        Categoria
        <input className={control} disabled={disabled} value={category} placeholder="ex.: Financeiro::Reembolso" onChange={(e) => onChange({ ...draft, title: joinTitle(e.target.value, name) })} />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Nome *
        <input className={control} disabled={disabled} value={name} onChange={(e) => onChange({ ...draft, title: joinTitle(category, e.target.value) })} />
      </label>
    </div>
  );
}

function MacroPreview({ itemId, data }: { itemId: string; data: RuleData }) {
  const { connectionId } = useAdmin();
  const [ticket, setTicket] = useState("");
  const run = useMutation({
    mutationFn: (t: string) => adminFetch<{ result: { ticket?: Record<string, unknown> } | null }>(connectionId, `macros/${itemId}/apply?ticket=${t}`),
  });
  const changes = Object.entries(run.data?.result?.ticket ?? {});
  const title = (field: string) => data.definitions?.actions.find((a) => a.field === field)?.title ?? field;
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Pré-visualizar em um ticket</legend>
      <p className="text-xs text-muted">Calcula o efeito da versão salva, sem aplicar nada no ticket.</p>
      <div className="flex gap-2">
        <input aria-label="Número do ticket de exemplo" inputMode="numeric" placeholder="Nº do ticket" className={control} value={ticket} onChange={(e) => setTicket(e.target.value.replace(/\D/g, ""))} />
        <Button variant="outline" disabled={!ticket || run.isPending} onClick={() => run.mutate(ticket)}>{run.isPending ? "Calculando…" : "Ver efeito"}</Button>
      </div>
      {run.isError && <p role="alert" className="text-sm text-danger-fg">{run.error.message}</p>}
      {run.isSuccess && (
        <dl className="space-y-1 rounded-lg bg-surface-2 p-3 text-sm" aria-label={`Efeito no ticket ${run.variables}`}>
          {changes.length === 0 && <p>Nada mudaria.</p>}
          {changes.map(([k, v]) => (
            <div key={k} className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="font-semibold">{title(k)}</dt>
              <dd className="break-words whitespace-pre-wrap">{typeof v === "object" && v ? ((v as { body?: string }).body ?? JSON.stringify(v)) : String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
    </fieldset>
  );
}

function ViewOutput({ draft, onChange, disabled, defs }: Pick<EditorProps, "draft" | "onChange" | "disabled"> & { defs: Definitions }) {
  const output = (draft.output ?? {}) as { columns?: (string | number)[]; group_by?: string; group_order?: string; sort_by?: string; sort_order?: string };
  const columns = output.columns ?? [];
  const available = defs.columns?.length ? defs.columns : VIEW_COLUMNS;
  const label = (id: unknown) => available.find((c) => String(c.value) === String(id))?.title ?? String(id);
  const set = (patch: Record<string, unknown>) => onChange({ ...draft, output: { ...output, ...patch } });
  const rest = available.filter((c) => !columns.some((x) => String(x) === String(c.value)));
  const move = (i: number, d: number) => {
    const next = [...columns];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ columns: next });
  };
  const order = (key: "group" | "sort", title: string, options: Option[]) => {
    const by = output[`${key}_by`] ?? "";
    return (
      <div className="grid grid-cols-[1fr_9rem] gap-2">
        <label className="space-y-1 text-xs text-muted">
          {title}
          <select
            className={control} disabled={disabled} value={String(by)}
            onChange={(e) => set({ [`${key}_by`]: e.target.value || null, [`${key}_order`]: e.target.value ? (output[`${key}_order`] ?? "asc") : null })}
          >
            <option value="">Nenhum</option>
            {by && !options.some((o) => String(o.value) === String(by)) && <option value={String(by)}>{label(by)}</option>}
            {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.title}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted">
          Direção
          <select className={control} disabled={disabled || !by} value={output[`${key}_order`] ?? "asc"} onChange={(e) => set({ [`${key}_order`]: e.target.value })}>
            <option value="asc">Crescente</option>
            <option value="desc">Decrescente</option>
          </select>
        </label>
      </div>
    );
  };
  return (
    <fieldset className="space-y-3 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Colunas, agrupamento e ordenação</legend>
      <ol className="space-y-1" aria-label="Colunas da visualização">
        {columns.map((c, i) => (
          <li key={String(c)} className="flex items-center gap-1 rounded-lg bg-surface-2 px-3 text-sm">
            <span className="min-w-0 flex-1 truncate">{label(c)}</span>
            {!disabled && (
              <>
                <Button variant="ghost" size="sm" aria-label={`Subir coluna ${label(c)}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                <Button variant="ghost" size="sm" aria-label={`Descer coluna ${label(c)}`} disabled={i === columns.length - 1} onClick={() => move(i, 1)}>↓</Button>
                <Button variant="ghost" size="sm" aria-label={`Remover coluna ${label(c)}`} onClick={() => set({ columns: removeAt(columns, i) })}><LuTrash2 aria-hidden className="size-4" /></Button>
              </>
            )}
          </li>
        ))}
      </ol>
      {!disabled && (
        <select
          aria-label="Adicionar coluna" className={control} value="" disabled={columns.length >= 10}
          onChange={(e) => { const c = rest.find((o) => String(o.value) === e.target.value); if (c) set({ columns: [...columns, c.value as string] }); }}
        >
          <option value="">{columns.length >= 10 ? "Máximo de 10 colunas" : "Adicionar coluna…"}</option>
          {rest.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.title}</option>)}
        </select>
      )}
      {order("group", "Agrupar por", defs.groupables ?? available)}
      {order("sort", "Ordenar por", defs.sortables ?? available)}
    </fieldset>
  );
}

function ViewPreview({ draft }: { draft: Item }) {
  const { connectionId } = useAdmin();
  const run = useMutation({
    mutationFn: () => {
      const c = getConditions(draft, "views");
      return adminFetch<{ columns: { id: string | number; title: string }[]; rows: Record<string, unknown>[] }>(connectionId, "views/preview", {
        method: "POST", body: { view: { all: c.all, any: c.any, output: draft.output } },
      });
    },
  });
  const cell = (v: unknown) => (v && typeof v === "object" ? String((v as { name?: string }).name ?? JSON.stringify(v)) : String(v ?? "—"));
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Prévia dos tickets</legend>
      <p className="text-xs text-muted">Usa o rascunho atual, antes de salvar. A Zendesk limita a 5 prévias por minuto.</p>
      <Button variant="outline" size="sm" disabled={run.isPending} onClick={() => run.mutate()}>{run.isPending ? "Carregando…" : "Mostrar prévia"}</Button>
      {run.isError && <p role="alert" className="text-sm text-danger-fg">{run.error.message}</p>}
      {run.data && (run.data.rows.length === 0 ? (
        <p role="status" className="text-sm text-muted">Nenhum ticket atende a estas condições.</p>
      ) : (
        <div className="relative overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[30rem] text-xs">
            <caption className="sr-only">Prévia dos tickets</caption>
            <thead>
              <tr className="bg-surface-2 text-left text-muted">{run.data.columns.map((c) => <th key={c.id} scope="col" className="px-2 py-1.5">{c.title}</th>)}</tr>
            </thead>
            <tbody>
              {run.data.rows.map((r, i) => (
                <tr key={i} className="border-t border-line">{run.data.columns.map((c) => <td key={c.id} className="px-2 py-1.5">{cell(r[String(c.id)])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </fieldset>
  );
}

function SlaTargets({ resource, draft, onChange, disabled }: Pick<EditorProps, "resource" | "draft" | "onChange" | "disabled">) {
  const list = (draft.policy_metrics ?? []) as Metric[];
  const metrics = resource === "group-slas" ? GROUP_SLA_METRICS : SLA_METRICS;
  const set = (priority: string, metric: string, patch: Parameters<typeof setTarget>[4]) => onChange({ ...draft, policy_metrics: setTarget(list, resource, priority, metric, patch) });
  return (
    <fieldset className="space-y-3 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Metas por prioridade (minutos)</legend>
      <p className="text-xs text-muted">Deixe vazio para não ter meta. Marque “úteis” para contar em horas úteis; desmarcado, conta em horas corridas.</p>
      {PRIORITIES.map(([priority, priorityLabel]) => (
        <div key={priority} role="group" aria-label={`Prioridade ${priorityLabel}`} className="rounded-lg bg-surface-2 p-3">
          <p className="mb-2 text-sm font-bold">{priorityLabel}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {metrics.map(([metric, metricLabel]) => {
              const t = getTarget(list, resource, priority, metric);
              return (
                <div key={metric} className="space-y-1">
                  <label className="block text-xs text-muted">
                    {metricLabel}
                    <input
                      type="number" min={1} className={control} disabled={disabled} value={t?.minutes ?? ""}
                      onChange={(e) => set(priority, metric, { minutes: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  </label>
                  <label className="flex min-h-8 items-center gap-2 text-xs">
                    <input type="checkbox" className="size-4 accent-[#4C5FD5]" disabled={disabled || !t} checked={t?.businessHours ?? false} onChange={(e) => set(priority, metric, { businessHours: e.target.checked })} />
                    úteis
                    <span className="sr-only">{`: ${metricLabel}, prioridade ${priorityLabel}`}</span>
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

function ScheduleEditor({ draft, onChange, disabled }: Pick<EditorProps, "draft" | "onChange" | "disabled">) {
  const { connectionId } = useAdmin();
  const zones = useQuery({
    queryKey: ["admin", connectionId, "time-zones"],
    queryFn: () => adminFetch<{ timeZones: { name: string; offset: string }[] }>(connectionId, "time-zones"),
    staleTime: Infinity,
  });
  const intervals = (draft.intervals ?? []) as Interval[];
  const holidays = (draft.holidays ?? []) as { id?: number; name?: string; start_date?: string; end_date?: string }[];
  const tz = String(draft.time_zone ?? "");
  const list = zones.data?.timeZones ?? [];
  const setIntervals = (next: Interval[]) => onChange({ ...draft, intervals: next });
  const setHoliday = (i: number, patch: object) => onChange({ ...draft, holidays: replaceAt(holidays, i, { ...holidays[i], ...patch }) });
  return (
    <>
      <label className="block space-y-1 text-sm font-semibold">
        Fuso horário *
        {list.length ? (
          <select className={control} disabled={disabled} value={tz} onChange={(e) => onChange({ ...draft, time_zone: e.target.value })}>
            {!list.some((z) => z.name === tz) && <option value={tz}>{tz}</option>}
            {list.map((z) => <option key={z.name} value={z.name}>{z.name} {z.offset && `(${z.offset})`}</option>)}
          </select>
        ) : (
          <input className={control} disabled={disabled} value={tz} onChange={(e) => onChange({ ...draft, time_zone: e.target.value })} />
        )}
      </label>

      <fieldset className="space-y-2 rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-bold">Intervalos por dia</legend>
        {DAYS.map((day, d) => (
          <div key={day} role="group" aria-label={day} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-2">
            <span className="w-20 text-sm font-semibold">{day}</span>
            {intervals.every((i) => toDayInterval(i).day !== d) && <span className="text-xs text-muted">Fechado</span>}
            {intervals.map((interval, i) => {
              const v = toDayInterval(interval);
              if (v.day !== d) return null;
              const set = (patch: object) => setIntervals(replaceAt(intervals, i, fromDayInterval({ ...v, ...patch })));
              return (
                <span key={i} className="flex items-center gap-1">
                  <input type="time" aria-label={`${day}: início`} className={cn(control, "w-28")} disabled={disabled} value={v.start} onChange={(e) => set({ start: e.target.value })} />
                  –
                  <input type="time" aria-label={`${day}: fim`} className={cn(control, "w-28")} disabled={disabled} value={v.end} onChange={(e) => set({ end: e.target.value })} />
                  {!disabled && <Button variant="ghost" size="sm" aria-label={`Remover intervalo de ${day}`} onClick={() => setIntervals(removeAt(intervals, i))}><LuTrash2 aria-hidden className="size-4" /></Button>}
                </span>
              );
            })}
            {!disabled && (
              <Button variant="ghost" size="sm" aria-label={`Adicionar intervalo em ${day}`} onClick={() => setIntervals([...intervals, fromDayInterval({ day: d, start: "09:00", end: "18:00" })])}>
                <LuPlus aria-hidden className="size-4" />
              </Button>
            )}
          </div>
        ))}
        <p className="text-xs text-muted">Fim “00:00” significa até a meia-noite.</p>
      </fieldset>

      <fieldset className="space-y-2 rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-bold">Feriados</legend>
        {holidays.map((h, i) => (
          <div key={h.id ?? `new-${i}`} role="group" aria-label={h.name || `Feriado ${i + 1}`} className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem_auto]">
            <input aria-label="Nome do feriado" placeholder="Nome" className={control} disabled={disabled} value={h.name ?? ""} onChange={(e) => setHoliday(i, { name: e.target.value })} />
            <input type="date" aria-label="Início do feriado" className={control} disabled={disabled} value={h.start_date ?? ""} onChange={(e) => setHoliday(i, { start_date: e.target.value, end_date: h.end_date || e.target.value })} />
            <input type="date" aria-label="Fim do feriado" className={control} disabled={disabled} value={h.end_date ?? ""} onChange={(e) => setHoliday(i, { end_date: e.target.value })} />
            {!disabled && <Button variant="ghost" size="sm" aria-label={`Remover feriado ${h.name ?? i + 1}`} onClick={() => onChange({ ...draft, holidays: removeAt(holidays, i) })}><LuTrash2 aria-hidden className="size-4" /></Button>}
          </div>
        ))}
        {!disabled && (
          <Button variant="outline" size="sm" onClick={() => onChange({ ...draft, holidays: [...holidays, { name: "", start_date: "", end_date: "" }] })}>
            <LuPlus aria-hidden className="size-4" /> Adicionar feriado
          </Button>
        )}
      </fieldset>
    </>
  );
}

function Notices({ errors, warnings }: { errors: string[]; warnings: string[] }) {
  return (
    <>
      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      )}
      {warnings.map((w) => (
        <p key={w} role="status" className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg"><LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {w}</p>
      ))}
    </>
  );
}

/** Parte específica de cada recurso de Regras na aba "Formulário". */
export function RuleEditor(props: EditorProps) {
  const { resource, draft, onChange, disabled, data, itemId } = props;
  if (resource === "schedules") return <><ScheduleEditor {...props} /><Notices errors={blockingErrors(resource, draft)} warnings={[]} /></>;
  if (!data.isRule) return null;
  if (data.pending) return <p role="status" className="text-sm text-muted">Carregando as definições da Zendesk…</p>;
  const defs = data.definitions ?? { all: [], any: [], actions: [] };
  const sentence = describeRule(draft, resource, defs);
  const common = { resource, draft, onChange, disabled, defs };

  return (
    <div className="space-y-4">
      {data.error && <p role="alert" className="rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">Não foi possível carregar as definições ({data.error}). As linhas aparecem como JSON.</p>}
      {sentence && <p className="rounded-lg bg-info-bg p-3 text-sm text-info-fg" aria-live="polite">{sentence}</p>}

      {resource === "triggers" && data.categories.length > 0 && (
        <label className="block space-y-1 text-sm font-semibold">
          Categoria
          <select className={control} disabled={disabled} value={String(draft.category_id ?? "")} onChange={(e) => onChange({ ...draft, category_id: e.target.value })}>
            {!draft.category_id && <option value="">Padrão da Zendesk</option>}
            {data.categories.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
          </select>
        </label>
      )}
      {resource === "automations" && (
        <p className="text-xs text-muted">Regra da Zendesk: use uma condição de tempo em “Atender TODAS” e uma ação que anule alguma condição, para não repetir a cada hora.</p>
      )}
      {resource === "macros" && <MacroTitle draft={draft} onChange={onChange} disabled={disabled} />}

      {resource !== "macros" && <Conditions {...common} anyGroup={resource !== "group-slas"} />}
      {(resource === "triggers" || resource === "automations" || resource === "macros") && <Actions {...common} />}

      {resource === "automations" && <Notices {...validateAutomation(draft)} />}
      {resource === "triggers" && <Notices errors={actionErrors(resource, draft)} warnings={[]} />}
      {resource === "views" && <ViewOutput {...common} />}
      {(resource === "views" || resource === "macros") && <Restriction {...props} groups={data.groups} />}
      {resource === "views" && <ViewPreview draft={draft} />}
      {resource === "macros" && itemId && <MacroPreview itemId={itemId} data={data} />}
      {resource.endsWith("slas") && <SlaTargets {...common} />}
    </div>
  );
}
