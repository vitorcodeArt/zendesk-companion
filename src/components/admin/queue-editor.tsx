"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Conditions, type EditorProps } from "./rule-editors";

/** Condições e grupos de uma fila. Nome, descrição e prioridade vêm do formulário genérico. */
export function QueueEditor({ draft, onChange, disabled, data }: EditorProps) {
  if (data.pending) return <Skeleton className="h-40 w-full" />;
  return (
    <div className="space-y-4">
      {data.definitions ? (
        <Conditions resource="queues" draft={draft} onChange={onChange} disabled={disabled} defs={data.definitions} />
      ) : (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">Não foi possível buscar as condições na Zendesk. Use a aba JSON.</p>
      )}
      {Array.isArray(draft.subqueues) ? (
        <p className="rounded-lg bg-info-bg p-3 text-sm text-info-fg">Fila dividida por porcentagem: os grupos ficam nas subfilas. Edite-as na aba JSON.</p>
      ) : (
        <>
          <GroupPicker legend="Grupos principais" field="primary_groups_id" draft={draft} onChange={onChange} disabled={disabled} groups={data.groups} />
          <GroupPicker legend="Grupos secundários (transbordo, opcional)" field="secondary_groups_id" draft={draft} onChange={onChange} disabled={disabled} groups={data.groups} />
        </>
      )}
    </div>
  );
}

function GroupPicker({ legend, field, draft, onChange, disabled, groups }: Pick<EditorProps, "draft" | "onChange" | "disabled"> & { legend: string; field: string; groups: EditorProps["data"]["groups"] }) {
  const selected = ((draft[field] ?? []) as number[]).map(Number);
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{legend}</legend>
      {groups.length === 0 ? <p className="text-sm text-muted">Nenhum grupo encontrado.</p> : (
        <div className="max-h-48 overflow-y-auto">
          {groups.map((g) => {
            const id = Number(g.value);
            return (
              <label key={id} className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox" className="size-4 accent-[#4C5FD5]" disabled={disabled} checked={selected.includes(id)}
                  onChange={(e) => onChange({ ...draft, [field]: e.target.checked ? [...selected, id] : selected.filter((x) => x !== id) })}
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
