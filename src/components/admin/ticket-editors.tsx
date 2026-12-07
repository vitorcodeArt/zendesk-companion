"use client";

import { useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuDownload, LuGripVertical, LuPlus, LuTrash2, LuUpload } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { LOOKUP_TARGETS, fieldTypes, hasOptions, importOptions, optionErrors, optionsToCsv, slugTag, type FieldOption } from "@/lib/admin/fields";
import { removeAt, replaceAt } from "@/lib/admin/rules/model";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import { download } from "./download";
import type { EditorProps } from "./rule-editors";
import { getByPath, useResourceList, type Item } from "./use-admin";

type Props = Pick<EditorProps, "resource" | "draft" | "onChange" | "disabled" | "itemId">;

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-[#4C5FD5]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function OptionsEditor({ draft, onChange, disabled }: Pick<Props, "draft" | "onChange" | "disabled">) {
  const options = (draft.custom_field_options ?? []) as FieldOption[];
  const set = (next: FieldOption[]) => onChange({ ...draft, custom_field_options: next });
  const [drag, setDrag] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const errors = optionErrors(options);

  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">Opções ({options.length})</legend>
      <p className="text-xs text-muted">Remover uma opção, ou mudar sua tag, apaga esse valor nos tickets e nas macros que o usam.</p>
      <ol className="space-y-1">
        {options.map((o, i) => (
          <li
            key={o.id ?? `new-${i}`} draggable={!disabled} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag !== null) set(move(options, drag, i)); setDrag(null); }}
            className="flex flex-wrap items-center gap-1 rounded-lg bg-surface-2 p-1"
          >
            <LuGripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-muted" />
            <input
              aria-label={`Nome da opção ${i + 1}`} placeholder="Nome" className={`${control} !w-auto min-w-32 flex-1`} disabled={disabled} value={o.name ?? ""}
              // opção nova: a tag acompanha o nome enquanto não for editada à mão
              onChange={(e) => set(replaceAt(options, i, { ...o, name: e.target.value, value: !o.id && (!o.value || o.value === slugTag(o.name)) ? slugTag(e.target.value) : o.value }))}
            />
            <input aria-label={`Tag da opção ${i + 1}`} placeholder="tag" className={`${control} !w-auto min-w-32 flex-1 font-mono`} disabled={disabled} value={o.value ?? ""} onChange={(e) => set(replaceAt(options, i, { ...o, value: e.target.value }))} />
            {!disabled && (
              <span className="ml-auto flex">
                <Button variant="ghost" size="sm" aria-label={`Subir opção ${i + 1}`} disabled={i === 0} onClick={() => set(move(options, i, i - 1))}><LuArrowUp aria-hidden className="size-4" /></Button>
                <Button variant="ghost" size="sm" aria-label={`Descer opção ${i + 1}`} disabled={i === options.length - 1} onClick={() => set(move(options, i, i + 1))}><LuArrowDown aria-hidden className="size-4" /></Button>
                <Button variant="ghost" size="sm" aria-label={`Remover opção ${i + 1}`} onClick={() => set(removeAt(options, i))}><LuTrash2 aria-hidden className="size-4" /></Button>
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {!disabled && (
          <>
            <Button variant="outline" size="sm" onClick={() => set([...options, { name: "", value: "" }])}><LuPlus aria-hidden className="size-4" /> Adicionar opção</Button>
            <Button variant="outline" size="sm" onClick={() => file.current?.click()}><LuUpload aria-hidden className="size-4" /> Importar CSV</Button>
            <input
              ref={file} type="file" accept=".csv,text/csv" className="sr-only" aria-label="Arquivo CSV de opções" tabIndex={-1}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const r = importOptions(options, await f.text());
                set(r.options);
                setMessage(`${r.added} opções novas e ${r.renamed} renomeadas. Nenhuma foi removida.`);
                e.target.value = "";
              }}
            />
          </>
        )}
        <Button variant="outline" size="sm" onClick={() => download("opcoes.csv", optionsToCsv(options), "text/csv")}><LuDownload aria-hidden className="size-4" /> Exportar CSV</Button>
      </div>
      <p className="text-xs text-muted" role="status">{message}</p>
      {errors.length > 0 && <ul role="alert" className="text-sm text-danger-fg">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
    </fieldset>
  );
}

/** Campos de ticket, de usuário e de organização. */
export function FieldEditor(props: Props) {
  const { resource, draft, onChange, disabled, itemId } = props;
  const set = (patch: Item) => onChange({ ...draft, ...patch });
  const type = String(draft.type ?? "text");
  const types = fieldTypes(resource);
  return (
    <div className="space-y-4">
      <label className="block space-y-1 text-sm font-semibold">
        Tipo
        <select
          className={control} disabled={disabled || itemId !== null} value={type}
          onChange={(e) => onChange({ ...draft, type: e.target.value, ...(hasOptions(e.target.value) ? { custom_field_options: draft.custom_field_options ?? [{ name: "", value: "" }] } : {}) })}
        >
          {!types.some(([v]) => v === type) && <option value={type}>{type}</option>}
          {types.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </label>

      {hasOptions(type) && <OptionsEditor {...props} />}
      {type === "regexp" && (
        <label className="block space-y-1 text-sm font-semibold">
          Expressão regular de validação
          <input className={`${control} font-mono`} disabled={disabled} value={String(draft.regexp_for_validation ?? "")} onChange={(e) => set({ regexp_for_validation: e.target.value })} />
        </label>
      )}
      {type === "checkbox" && (
        <label className="block space-y-1 text-sm font-semibold">
          Tag adicionada quando marcado
          <input className={`${control} font-mono`} disabled={disabled} value={String(draft.tag ?? "")} onChange={(e) => set({ tag: e.target.value })} />
        </label>
      )}
      {type === "lookup" && (
        <label className="block space-y-1 text-sm font-semibold">
          Aponta para
          <select className={control} disabled={disabled || itemId !== null} value={String(draft.relationship_target_type ?? "")} onChange={(e) => set({ relationship_target_type: e.target.value })}>
            <option value="">Selecione…</option>
            {draft.relationship_target_type && !LOOKUP_TARGETS.some(([v]) => v === draft.relationship_target_type) ? <option value={String(draft.relationship_target_type)}>{String(draft.relationship_target_type)}</option> : null}
            {LOOKUP_TARGETS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
      )}

      {resource === "ticket-fields" && (
        <fieldset className="rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-bold">Agentes e clientes</legend>
          <Check label="Obrigatório para o agente resolver o ticket" checked={Boolean(draft.required)} disabled={disabled} onChange={(v) => set({ required: v })} />
          <Check label="Visível para o cliente" checked={Boolean(draft.visible_in_portal)} disabled={disabled} onChange={(v) => set(v ? { visible_in_portal: true } : { visible_in_portal: false, editable_in_portal: false, required_in_portal: false })} />
          <Check label="Editável pelo cliente" checked={Boolean(draft.editable_in_portal)} disabled={disabled || !draft.visible_in_portal} onChange={(v) => set(v ? { editable_in_portal: true } : { editable_in_portal: false, required_in_portal: false })} />
          <Check label="Obrigatório para o cliente" checked={Boolean(draft.required_in_portal)} disabled={disabled || !draft.editable_in_portal} onChange={(v) => set({ required_in_portal: v })} />
          <label className="mt-2 block space-y-1 text-sm">
            Título exibido ao cliente
            <input className={control} disabled={disabled} value={String(draft.title_in_portal ?? "")} onChange={(e) => set({ title_in_portal: e.target.value })} />
          </label>
        </fieldset>
      )}
    </div>
  );
}

type Child = Item & { id: number; is_required?: boolean; required_on_statuses?: { type: string; statuses?: string[] } };
type Condition = Item & { parent_field_id: number; value: unknown; child_fields: Child[] };
const STATUSES: [string, string][] = [["new", "Novo"], ["open", "Aberto"], ["pending", "Pendente"], ["hold", "Em espera"], ["solved", "Resolvido"]];

function ConditionList({
  title, conditions, forAgent, formFields, disabled, onChange,
}: { title: string; conditions: Condition[]; forAgent: boolean; formFields: Item[]; disabled: boolean; onChange: (c: Condition[]) => void }) {
  const parents = formFields.filter((f) => ["tagger", "checkbox", "tickettype", "priority", "custom_status", "status"].includes(String(f.type)));
  const valuesOf = (id: number): [unknown, string][] => {
    const f = formFields.find((x) => x.id === id);
    if (f?.type === "checkbox") return [[true, "Marcado"], [false, "Desmarcado"]];
    const options = ((f?.custom_field_options ?? f?.system_field_options ?? []) as { name: string; value: string }[]);
    return options.map((o) => [o.value, o.name]);
  };
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{title}</legend>
      {conditions.length === 0 && <p className="text-sm text-muted">Nenhuma condição.</p>}
      {conditions.map((c, i) => {
        const set = (patch: Partial<Condition>) => onChange(replaceAt(conditions, i, { ...c, ...patch } as Condition));
        const values = valuesOf(c.parent_field_id);
        const current = String(c.value ?? "");
        return (
          <div key={i} role="group" aria-label={`Condição ${i + 1}`} className="space-y-2 rounded-lg bg-surface-2 p-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Quando</span>
              <select aria-label="Campo que controla" className={`${control} !w-48`} disabled={disabled} value={c.parent_field_id} onChange={(e) => set({ parent_field_id: Number(e.target.value), value: valuesOf(Number(e.target.value))[0]?.[0] ?? "" })}>
                {!parents.some((p) => p.id === c.parent_field_id) && <option value={c.parent_field_id}>Campo {c.parent_field_id}</option>}
                {parents.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.title)}</option>)}
              </select>
              <span>for</span>
              {values.length ? (
                <select aria-label="Valor" className={`${control} !w-48`} disabled={disabled} value={current} onChange={(e) => set({ value: values.find(([v]) => String(v) === e.target.value)?.[0] ?? e.target.value })}>
                  {!values.some(([v]) => String(v) === current) && <option value={current}>{current || "(vazio)"}</option>}
                  {values.map(([v, label]) => <option key={String(v)} value={String(v)}>{label}</option>)}
                </select>
              ) : (
                <input aria-label="Valor" className={`${control} !w-48`} disabled={disabled} value={current} onChange={(e) => set({ value: e.target.value })} />
              )}
              {!disabled && <Button variant="ghost" size="sm" aria-label={`Remover condição ${i + 1}`} onClick={() => onChange(removeAt(conditions, i))}><LuTrash2 aria-hidden className="size-4" /></Button>}
            </div>
            <p className="text-xs text-muted">mostrar:</p>
            {formFields.filter((f) => f.id !== c.parent_field_id).map((f) => {
              const id = Number(f.id);
              const j = c.child_fields.findIndex((x) => x.id === id);
              const child = c.child_fields[j];
              const setChild = (patch: Partial<Child>) => set({ child_fields: replaceAt(c.child_fields, j, { ...child, ...patch } as Child) });
              return (
                <div key={id} className="flex flex-wrap items-center gap-x-3">
                  <Check
                    label={String(f.title)} checked={j >= 0} disabled={disabled}
                    onChange={(on) => set({ child_fields: on ? [...c.child_fields, { id, is_required: false, ...(forAgent ? { required_on_statuses: { type: "NO_STATUSES" } } : {}) }] : removeAt(c.child_fields, j) })}
                  />
                  {child && !forAgent && <Check label="obrigatório" checked={Boolean(child.is_required)} disabled={disabled} onChange={(v) => setChild({ is_required: v })} />}
                  {child && forAgent && (
                    <>
                      <select
                        aria-label={`Obrigatoriedade de ${String(f.title)}`} className={`${control} !w-52`} disabled={disabled} value={child.required_on_statuses?.type ?? (child.is_required ? "ALL_STATUSES" : "NO_STATUSES")}
                        onChange={(e) => setChild({ is_required: e.target.value !== "NO_STATUSES", required_on_statuses: e.target.value === "SOME_STATUSES" ? { type: e.target.value, statuses: ["solved"] } : { type: e.target.value } })}
                      >
                        <option value="NO_STATUSES">Opcional</option>
                        <option value="ALL_STATUSES">Obrigatório sempre</option>
                        <option value="SOME_STATUSES">Obrigatório em alguns status</option>
                      </select>
                      {child.required_on_statuses?.type === "SOME_STATUSES" && STATUSES.map(([v, label]) => {
                        const statuses = child.required_on_statuses?.statuses ?? [];
                        return <Check key={v} label={label} checked={statuses.includes(v)} disabled={disabled} onChange={(on) => setChild({ required_on_statuses: { type: "SOME_STATUSES", statuses: on ? [...statuses, v] : statuses.filter((s) => s !== v) } })} />;
                      })}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {!disabled && (
        <Button variant="outline" size="sm" disabled={!parents.length} onClick={() => onChange([...conditions, { parent_field_id: Number(parents[0].id), value: valuesOf(Number(parents[0].id))[0]?.[0] ?? "", child_fields: [] }])}>
          <LuPlus aria-hidden className="size-4" /> Adicionar condição
        </Button>
      )}
    </fieldset>
  );
}

export function FormEditor({ draft, onChange, disabled }: Props) {
  const { connectionId } = useAdmin();
  const fields = useResourceList(connectionId, "ticket-fields");
  const brands = useResourceList(connectionId, "brands");
  const [drag, setDrag] = useState<number | null>(null);
  const ids = (draft.ticket_field_ids ?? []) as number[];
  const byId = new Map((fields.data?.items ?? []).map((f) => [Number(f.id), f]));
  const title = (id: number) => String(getByPath(byId.get(id) ?? {}, "title") ?? `Campo ${id}`);
  const set = (next: number[]) => onChange({ ...draft, ticket_field_ids: next });
  const available = (fields.data?.items ?? []).filter((f) => !ids.includes(Number(f.id)) && f.active !== false);
  const formFields = ids.map((id) => byId.get(id) ?? { id, title: `Campo ${id}` });
  const brandIds = (draft.restricted_brand_ids ?? []) as number[];

  if (fields.isPending) return <p role="status" className="text-sm text-muted">Carregando os campos…</p>;
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2 rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-bold">Campos do formulário (na ordem de exibição)</legend>
        <ol className="space-y-1">
          {ids.map((id, i) => (
            <li
              key={id} draggable={!disabled} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (drag !== null) set(move(ids, drag, i)); setDrag(null); }}
              className="flex items-center gap-1 rounded-lg bg-surface-2 px-2 text-sm"
            >
              <LuGripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-muted" />
              <span className="min-w-0 flex-1 truncate py-2">{title(id)}</span>
              {!disabled && (
                <>
                  <Button variant="ghost" size="sm" aria-label={`Subir ${title(id)}`} disabled={i === 0} onClick={() => set(move(ids, i, i - 1))}><LuArrowUp aria-hidden className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label={`Descer ${title(id)}`} disabled={i === ids.length - 1} onClick={() => set(move(ids, i, i + 1))}><LuArrowDown aria-hidden className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label={`Tirar ${title(id)} do formulário`} onClick={() => set(removeAt(ids, i))}><LuTrash2 aria-hidden className="size-4" /></Button>
                </>
              )}
            </li>
          ))}
        </ol>
        {!disabled && (
          <select aria-label="Adicionar campo ao formulário" className={control} value="" onChange={(e) => e.target.value && set([...ids, Number(e.target.value)])}>
            <option value="">Adicionar campo…</option>
            {available.map((f) => <option key={String(f.id)} value={String(f.id)}>{String(f.title)}</option>)}
          </select>
        )}
      </fieldset>

      <ConditionList title="Condições para agentes" forAgent conditions={(draft.agent_conditions ?? []) as Condition[]} formFields={formFields} disabled={disabled} onChange={(c) => onChange({ ...draft, agent_conditions: c })} />
      <Check label="Visível para o cliente" checked={Boolean(draft.end_user_visible)} disabled={disabled} onChange={(v) => onChange({ ...draft, end_user_visible: v })} />
      <ConditionList title="Condições para clientes" forAgent={false} conditions={(draft.end_user_conditions ?? []) as Condition[]} formFields={formFields} disabled={disabled} onChange={(c) => onChange({ ...draft, end_user_conditions: c })} />

      <fieldset className="rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-bold">Marcas</legend>
        <Check label="Aparece em todas as marcas" checked={draft.in_all_brands !== false} disabled={disabled} onChange={(v) => onChange({ ...draft, in_all_brands: v, restricted_brand_ids: v ? [] : brandIds })} />
        {draft.in_all_brands === false && (brands.data?.items ?? []).map((b) => {
          const id = Number(b.id);
          return <Check key={id} label={String(b.name)} checked={brandIds.includes(id)} disabled={disabled} onChange={(on) => onChange({ ...draft, restricted_brand_ids: on ? [...brandIds, id] : brandIds.filter((x) => x !== id) })} />;
        })}
      </fieldset>
    </div>
  );
}
