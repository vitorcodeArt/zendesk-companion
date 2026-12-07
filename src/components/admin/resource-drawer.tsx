"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FormField, ResourceDef } from "@/lib/admin/resources";
import { stableStringify } from "@/lib/admin/diff";
import { canAskClaude } from "@/lib/admin/ask";
import { AskClaude } from "./ask-claude";
import { cn } from "@/lib/utils";
import { Drawer } from "./overlay";
import { ResourceEditor, blockingErrors, hasWideEditor } from "./resource-editor";
import { RuleTestButton, canTestRule } from "./rule-test";
import { HANDLED_FIELDS } from "./rule-editors";
import type { RuleData } from "./use-rules";
import { getByPath, type Item } from "./use-admin";

const input =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none disabled:opacity-60 sm:text-sm";

function FieldInput({ f, value, disabled, onChange }: { f: FormField; value: unknown; disabled: boolean; onChange: (v: unknown) => void }) {
  const id = `f-${f.key}`;
  if (f.type === "boolean") {
    return (
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input id={id} type="checkbox" disabled={disabled} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-[#4C5FD5]" />
        {f.label}
      </label>
    );
  }
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-semibold">{f.label}{f.required && <span aria-hidden className="text-danger-fg"> *</span>}</label>
      {f.type === "textarea" ? (
        <textarea id={id} rows={4} disabled={disabled} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={cn(input, "py-2")} />
      ) : f.type === "select" ? (
        <select id={id} disabled={disabled} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={input}>
          {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input
          id={id} disabled={disabled} type={f.type === "number" ? "number" : "text"} value={String(value ?? "")} required={f.required}
          onChange={(e) => onChange(f.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)} className={input}
        />
      )}
      {f.help && <p className="text-xs text-muted">{f.help}</p>}
    </div>
  );
}

/** Detalhe/edição de um item, com as abas "Formulário" e "JSON" sincronizadas sobre o mesmo rascunho. */
export function ResourceDrawer({
  def, mode, title, initial, canWrite, data, onClose, onSubmit,
}: {
  def: ResourceDef; mode: "create" | "edit"; title: string; initial: Item; canWrite: boolean; data: RuleData; onClose: () => void; onSubmit: (draft: Item) => void;
}) {
  const [tab, setTab] = useState<"form" | "json">("form");
  const [draft, setDraft] = useState<Item>(initial);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(initial, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const editable = canWrite && !def.readOnly && (mode === "create" ? Boolean(def.endpoints.create) : Boolean(def.endpoints.update));
  const dirty = mode === "create" || stableStringify(draft) !== stableStringify(initial);
  const missing = def.form.filter((f) => f.required && f.type !== "boolean" && (getByPath(draft, f.key) === undefined || getByPath(draft, f.key) === "" || getByPath(draft, f.key) === null));

  function onJson(text: string) {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("O JSON deve ser um objeto.");
      setDraft(parsed as Item);
      setJsonError(null);
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : "JSON inválido");
    }
  }

  const invalid = blockingErrors(def.key, draft);
  const blocked = !editable || !dirty || Boolean(jsonError) || missing.length > 0 || invalid.length > 0;
  const fields = def.form.filter((f) => !HANDLED_FIELDS[def.key]?.includes(f.key));
  const wide = data.isRule || hasWideEditor(def.key);
  const change = (next: Item) => {
    setDraft(next);
    setJsonText(JSON.stringify(next, null, 2));
  };

  return (
    <Drawer
      title={title} onClose={onClose} wide={wide}
      footer={
        <>
          {!editable && <span className="mr-auto text-xs text-muted">Somente leitura</span>}
          {missing.length > 0 && editable && <span role="status" className="mr-auto text-xs text-danger-fg">Preencha: {missing.map((m) => m.label).join(", ")}</span>}
          <Button variant="outline" onClick={onClose}>{editable ? "Cancelar" : "Fechar"}</Button>
          {editable && <Button disabled={blocked} onClick={() => onSubmit(draft)}>Revisar alterações</Button>}
        </>
      }
    >
      <div className="space-y-4">
        <div role="tablist" aria-label="Modo de edição" className="flex gap-1 border-b border-line">
          {([["form", "Formulário"], ["json", "JSON"]] as const).map(([id, label]) => (
            <button
              key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
              className={cn("-mb-px min-h-11 border-b-2 px-3 text-sm focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none", tab === id ? "border-primary font-semibold" : "border-transparent text-muted")}
            >
              {label}
            </button>
          ))}
        </div>

        {(canTestRule(def.key) || (mode === "edit" && canAskClaude(def.key))) && (
          <div className="flex flex-wrap justify-end gap-2">
            {canTestRule(def.key) && !jsonError && <RuleTestButton resource={def.key} item={draft} />}
            {mode === "edit" && canAskClaude(def.key) && <AskClaude resource={def.key} id={String(initial[def.idKey])} name={title} />}
          </div>
        )}

        {tab === "form" ? (
          <div role="tabpanel" id="panel-form" aria-labelledby="tab-form" className="space-y-4">
            {fields.length === 0 && !wide && <p className="text-sm text-muted">Este recurso não tem campos simples. Use a aba JSON.</p>}
            {fields.map((f) => <FieldInput key={f.key} f={f} value={getByPath(draft, f.key)} disabled={!editable || (f.createOnly === true && mode === "edit")} onChange={(v) => change({ ...draft, [f.key]: v })} />)}
            <ResourceEditor resource={def.key} draft={draft} onChange={change} disabled={!editable} data={data} itemId={mode === "edit" ? String(initial[def.idKey]) : null} />
            {def.hint && <p className="rounded-lg bg-info-bg p-3 text-xs text-info-fg">{def.hint}</p>}
          </div>
        ) : (
          <div role="tabpanel" id="panel-json" aria-labelledby="tab-json" className="space-y-2">
            <label htmlFor="json-editor" className="sr-only">JSON do item</label>
            <textarea
              id="json-editor" rows={22} spellCheck={false} readOnly={!editable} value={jsonText} onChange={(e) => onJson(e.target.value)}
              aria-invalid={Boolean(jsonError)}
              className="w-full resize-y rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
            />
            {jsonError && <p role="alert" className="text-sm text-danger-fg">{jsonError}</p>}
          </div>
        )}
      </div>
    </Drawer>
  );
}
