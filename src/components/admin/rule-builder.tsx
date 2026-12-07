"use client";

import { useState } from "react";
import { LuPlus, LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { FieldDef, Option } from "@/lib/admin/rules/definitions";
import { OPERATOR_LABELS, VALUE_LABELS } from "@/lib/admin/rules/labels";
import { canRender, changeOperator, isTerminal, newRow, removeAt, replaceAt, tupleLabels, type Row } from "@/lib/admin/rules/model";
import { cn } from "@/lib/utils";
import { control } from "./controls";

/** Opções com o valor atual preservado, mesmo que não esteja na lista da Zendesk. */
function Select({ label, value, options, disabled, onChange }: { label: string; value: unknown; options: Option[]; disabled: boolean; onChange: (v: Option["value"]) => void }) {
  const current = String(value ?? "");
  const list = options.some((o) => String(o.value) === current) ? options : [{ value: current, title: current || "(vazio)" }, ...options];
  return (
    <select
      aria-label={label} className={control} disabled={disabled} value={current}
      onChange={(e) => onChange(list.find((o) => String(o.value) === e.target.value)?.value ?? e.target.value)}
    >
      {list.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.title}</option>)}
    </select>
  );
}

function ValueInput({ row, def, disabled, onChange }: { row: Row; def: FieldDef; disabled: boolean; onChange: (v: unknown) => void }) {
  const value = row.value;
  const options = def.values?.map((o) => ({ ...o, title: VALUE_LABELS[def.field]?.[String(o.value)] ?? o.title }));

  const parts = tupleLabels(def.field);
  if (parts || (Array.isArray(value) && !options)) {
    const list = Array.isArray(value) ? value : [value ?? ""];
    return (
      <div className="grid gap-2">
        {list.map((v, i) => {
          const label = parts?.[i] ?? `Valor ${i + 1}`;
          const set = (next: unknown) => onChange(replaceAt(list, i, next));
          const long = i === list.length - 1 && list.length > 1;
          return (
            <label key={i} className="grid gap-1 text-xs text-muted">
              {label}
              {long ? (
                <textarea className={cn(control, "py-2")} rows={3} disabled={disabled} value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
              ) : (
                <input className={control} disabled={disabled} value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
              )}
            </label>
          );
        })}
      </div>
    );
  }
  if (Array.isArray(value) && options) {
    const selected = new Set(value.map(String));
    return (
      <fieldset className="max-h-40 overflow-y-auto rounded-lg border border-line p-2">
        <legend className="sr-only">Valores de {def.title}</legend>
        {options.map((o) => (
          <label key={String(o.value)} className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox" className="size-4 accent-[#4C5FD5]" disabled={disabled} checked={selected.has(String(o.value))}
              onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => String(v) !== String(o.value)))}
            />
            {o.title}
          </label>
        ))}
      </fieldset>
    );
  }
  if (options) return <Select label="Valor" value={value} options={options} disabled={disabled} onChange={onChange} />;
  if (def.field.startsWith("comment_value") || def.field === "reply_public") {
    return <textarea aria-label="Valor" className={cn(control, "py-2")} rows={4} disabled={disabled} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  return <input aria-label="Valor" className={control} disabled={disabled} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
}

/** Linha que o construtor não sabe desenhar: JSON editável da própria linha (nunca bloqueia a edição). */
function RawRow({ row, disabled, onChange }: { row: unknown; disabled: boolean; onChange: (r: Row) => void }) {
  const [text, setText] = useState(() => JSON.stringify(row, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid flex-1 gap-1">
      <span className="text-xs text-muted">Condição/ação fora do construtor — edite o JSON</span>
      <textarea
        aria-label="JSON da linha" aria-invalid={Boolean(error)} spellCheck={false} readOnly={disabled} rows={Math.min(8, text.split("\n").length)}
        className={cn(control, "py-2 font-mono !text-xs")} value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value) as Row);
            setError(null);
          } catch {
            setError("JSON inválido: a linha mantém o último valor válido.");
          }
        }}
      />
      {error && <span role="alert" className="text-xs text-danger-fg">{error}</span>}
    </div>
  );
}

/** Uma lista de linhas campo → operador → valor (condições) ou campo → valor (ações). */
export function RowList({
  legend, rows, defs, kind, disabled, onChange,
}: { legend: string; rows: Row[]; defs: FieldDef[]; kind: "condition" | "action"; disabled: boolean; onChange: (rows: Row[]) => void }) {
  // identidade estável por linha: remover uma não pode reaproveitar o estado do JSON da outra
  const [ids, setIds] = useState<number[]>(() => rows.map((_, i) => i));
  const keys = rows.map((_, i) => ids[i] ?? i + 1000);
  const withOperator = kind === "condition";
  const fieldOptions = defs.map((d) => ({ value: d.field, title: d.title }));
  const noun = withOperator ? "condição" : "ação";

  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{legend}</legend>
      {rows.length === 0 && <p className="text-sm text-muted">Nenhuma {noun}.</p>}
      {rows.map((row, i) => {
        const def = defs.find((d) => d.field === row?.field);
        const set = (next: Row) => onChange(replaceAt(rows, i, next));
        return (
          <div key={keys[i]} role="group" aria-label={`${noun} ${i + 1}`} className="flex items-start gap-2 rounded-lg bg-surface-2 p-2">
            {def && canRender(row, defs) ? (
              <div className={cn("grid min-w-0 flex-1 gap-2", withOperator ? "sm:grid-cols-[1.2fr_1fr_1.5fr]" : "sm:grid-cols-[1fr_2fr]")}>
                <Select label="Campo" value={row.field} options={fieldOptions} disabled={disabled} onChange={(f) => set(newRow(defs.find((d) => d.field === f)!, withOperator))} />
                {withOperator && (
                  <Select
                    label="Operador" value={row.operator} disabled={disabled}
                    options={(def.operators ?? []).map((o) => ({ value: o.value, title: OPERATOR_LABELS[o.value] ?? o.title }))}
                    onChange={(o) => set(changeOperator(row, String(o), def))}
                  />
                )}
                {isTerminal(def, row.operator) ? <span aria-hidden /> : <ValueInput row={row} def={def} disabled={disabled} onChange={(v) => set({ ...row, value: v })} />}
              </div>
            ) : (
              <RawRow row={row} disabled={disabled} onChange={set} />
            )}
            {!disabled && (
              <Button variant="ghost" size="sm" aria-label={`Remover ${noun} ${i + 1}`} onClick={() => { setIds(removeAt(keys, i)); onChange(removeAt(rows, i)); }}>
                <LuTrash2 aria-hidden className="size-4" />
              </Button>
            )}
          </div>
        );
      })}
      {!disabled && (
        <Button
          variant="outline" size="sm" disabled={defs.length === 0}
          onClick={() => { setIds([...keys, Math.max(-1, ...keys) + 1]); onChange([...rows, newRow(defs[0], withOperator)]); }}
        >
          <LuPlus aria-hidden className="size-4" /> Adicionar {noun}
        </Button>
      )}
    </fieldset>
  );
}
