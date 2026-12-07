"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuCheck, LuCopy, LuPlay, LuPlus, LuTrash2 } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { findPlaceholderUsage, placeholderOf, variantErrors, type Variant } from "@/lib/admin/dynamic-content";
import { removeAt, replaceAt } from "@/lib/admin/rules/model";
import { useAdmin } from "./admin-context";
import { formatWhen } from "./change-labels";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { control } from "./controls";
import type { EditorProps } from "./rule-editors";
import { Check } from "./ticket-editors";
import { adminFetch, useResourceList, type Item } from "./use-admin";

type Props = Pick<EditorProps, "draft" | "onChange" | "disabled" | "itemId">;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline" size="sm" aria-label={label}
      onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
    >
      {copied ? <LuCheck aria-hidden className="size-4" /> : <LuCopy aria-hidden className="size-4" />}
      <span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
    </Button>
  );
}

export function DynamicContentEditor({ draft, onChange, disabled, itemId }: Props) {
  const { connectionId } = useAdmin();
  const locales = useQuery({
    queryKey: ["admin", connectionId, "locales"],
    queryFn: () => adminFetch<{ locales: { id: number; locale: string; name: string }[] }>(connectionId, "locales"),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const macros = useResourceList(connectionId, "macros", itemId !== null);
  const triggers = useResourceList(connectionId, "triggers", itemId !== null);
  const automations = useResourceList(connectionId, "automations", itemId !== null);
  const variants = (draft.variants ?? []) as Variant[];
  const options = locales.data?.locales ?? [];
  const set = (next: Variant[]) => {
    const main = next.find((v) => v.default);
    // na criação a Zendesk exige o idioma padrão do item
    onChange({ ...draft, variants: next, ...(itemId === null && main ? { default_locale_id: main.locale_id } : {}) });
  };
  const placeholder = itemId !== null ? placeholderOf(draft) : "";
  const usage = placeholder ? findPlaceholderUsage(placeholder, { Macros: macros.data?.items, Gatilhos: triggers.data?.items, Automações: automations.data?.items }) : [];
  const loadingUsage = macros.isLoading || triggers.isLoading || automations.isLoading;
  const name = (id: number) => options.find((l) => l.id === id)?.name ?? `Idioma ${id}`;

  return (
    <div className="space-y-4">
      {placeholder && (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 rounded bg-surface-2 px-2 py-1 text-sm break-all">{placeholder}</code>
            <CopyButton text={placeholder} label={`Copiar ${placeholder}`} />
          </div>
          <p className="text-sm font-semibold">Onde é usado</p>
          {loadingUsage ? <p role="status" className="text-sm text-muted">Procurando…</p> : usage.length === 0 ? (
            <p className="text-sm text-muted">Não aparece em macros, gatilhos nem automações.</p>
          ) : (
            <ul className="text-sm">{usage.map((u) => <li key={u.kind}><b>{u.kind}:</b> {u.names.join(", ")}</li>)}</ul>
          )}
        </div>
      )}
      <fieldset className="space-y-3 rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-bold">Variantes por idioma ({variants.length})</legend>
        {locales.isError && <p role="alert" className="text-sm text-danger-fg">{locales.error.message}</p>}
        {variants.map((v, i) => {
          const patch = (p: Partial<Variant>) => set(replaceAt(variants, i, { ...v, ...p }));
          return (
            <div key={v.id ?? `new-${i}`} role="group" aria-label={`Variante ${i + 1}`} className="space-y-2 rounded-lg bg-surface-2 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Idioma" className={`${control} !w-auto min-w-40 flex-1`} disabled={disabled || v.id !== undefined} value={v.locale_id || ""} onChange={(e) => patch({ locale_id: Number(e.target.value) })}>
                  <option value="">Idioma…</option>
                  {v.locale_id && !options.some((l) => l.id === v.locale_id) ? <option value={v.locale_id}>{name(v.locale_id)}</option> : null}
                  {options.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.locale})</option>)}
                </select>
                {(v as Item).outdated === true && <Badge tone="warning">desatualizada</Badge>}
                <label className="flex min-h-9 items-center gap-2 text-sm">
                  <input type="radio" name="dc-default" className="size-4 accent-[#4C5FD5]" checked={v.default === true} disabled={disabled} onChange={() => set(variants.map((x, j) => ({ ...x, default: j === i, ...(j === i ? { active: true } : {}) })))} />
                  Padrão
                </label>
                <Check label="Ativa" checked={v.active !== false} disabled={disabled || v.default === true} onChange={(on) => patch({ active: on })} />
                {!disabled && <Button variant="ghost" size="sm" aria-label={`Remover variante ${i + 1}`} disabled={v.default === true && variants.length > 1} onClick={() => set(removeAt(variants, i))}><LuTrash2 aria-hidden className="size-4" /></Button>}
              </div>
              <textarea aria-label="Conteúdo" rows={3} className={`${control} py-2`} disabled={disabled} value={v.content ?? ""} onChange={(e) => patch({ content: e.target.value })} />
            </div>
          );
        })}
        {!disabled && (
          <Button variant="outline" size="sm" onClick={() => set([...variants, { locale_id: 0, content: "", default: variants.length === 0, active: true }])}>
            <LuPlus aria-hidden className="size-4" /> Adicionar variante
          </Button>
        )}
        {variantErrors(variants).length > 0 && <ul role="alert" className="text-sm text-danger-fg">{variantErrors(variants).map((e) => <li key={e}>{e}</li>)}</ul>}
      </fieldset>
    </div>
  );
}

export function SupportAddressEditor({ draft, onChange, disabled }: Props) {
  const { connectionId } = useAdmin();
  const brands = useResourceList(connectionId, "brands");
  const statuses: [string, string][] = [["forwarding_status", "Encaminhamento"], ["spf_status", "SPF"], ["domain_verification_status", "Verificação do domínio"]];
  const known = statuses.filter(([k]) => typeof draft[k] === "string");
  return (
    <div className="space-y-4">
      <label className="block space-y-1 text-sm font-semibold">
        Marca
        <select className={control} disabled={disabled} value={String(draft.brand_id ?? "")} onChange={(e) => onChange({ ...draft, brand_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Padrão da conta</option>
          {(brands.data?.items ?? []).map((b) => <option key={String(b.id)} value={String(b.id)}>{String(b.name)}</option>)}
        </select>
      </label>
      {known.length > 0 && (
        <dl className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-3">
          {known.map(([k, label]) => (
            <div key={k}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd><Badge tone={draft[k] === "verified" ? "success" : draft[k] === "failed" ? "danger" : "warning"}>{String(draft[k])}</Badge></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

type Invocation = Item & { id?: string; status?: string; latest_completed_at?: string; created_at?: string; status_code?: number };

export function WebhookEditor({ draft, disabled, itemId }: Props) {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const [payload, setPayload] = useState('{"teste": true}');
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [result, setResult] = useState<{ status: number | null; body: string } | null>(null);
  const invocations = useQuery({
    queryKey: ["admin", connectionId, "invocations", itemId],
    enabled: itemId !== null,
    queryFn: () => adminFetch<{ invocations: Invocation[] }>(connectionId, `webhooks/${encodeURIComponent(itemId!)}/invocations`),
    retry: false,
  });
  const auth = draft.authentication as { type?: string } | undefined;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Autenticação: <b className="text-text">{auth?.type ?? "nenhuma"}</b>{auth ? " · credenciais ocultas" : ""}. Para definir ou trocar, use o Admin Center.</p>
      {itemId !== null && (
        <>
          <fieldset className="space-y-2 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-bold">Testar</legend>
            <p className="text-xs text-muted">Faz uma chamada real ao endpoint salvo do webhook.</p>
            <textarea aria-label="Corpo do teste" rows={3} className={`${control} py-2 font-mono`} value={payload} onChange={(e) => setPayload(e.target.value)} />
            <Button
              variant="outline" size="sm" disabled={disabled || readOnly}
              onClick={() => setConfirm({
                title: `Testar “${String(draft.name)}”`,
                before: null,
                after: { endpoint: draft.endpoint, metodo: draft.http_method, corpo: payload },
                confirmLabel: "Enviar teste",
                warning: "O endpoint receberá uma requisição de verdade e pode agir sobre ela.",
                run: async () => {
                  setResult(await adminFetch(connectionId, `webhooks/${encodeURIComponent(itemId)}/test`, { method: "POST", body: { payload } }));
                  void invocations.refetch();
                },
              })}
            >
              <LuPlay aria-hidden className="size-4" /> Testar webhook
            </Button>
            {result && (
              <div role="status" className="space-y-1 text-sm">
                <p>Resposta: <Badge tone={result.status !== null && result.status < 300 ? "success" : "danger"}>HTTP {result.status ?? "?"}</Badge></p>
                {result.body && <pre className="max-h-40 overflow-auto rounded-lg bg-surface-2 p-2 text-xs whitespace-pre-wrap">{result.body}</pre>}
              </div>
            )}
          </fieldset>
          <fieldset className="space-y-2 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-bold">Invocações recentes (7 dias)</legend>
            {invocations.isError ? <p role="alert" className="text-sm text-danger-fg">{invocations.error.message}</p> : invocations.isPending ? (
              <p role="status" className="text-sm text-muted">Carregando…</p>
            ) : invocations.data.invocations.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma invocação registrada.</p>
            ) : (
              <ul className="max-h-56 divide-y divide-line overflow-y-auto text-xs">
                {invocations.data.invocations.map((v, i) => {
                  const when = v.latest_completed_at ?? v.created_at;
                  return (
                    <li key={v.id ?? i} className="flex flex-wrap items-center gap-2 py-1.5">
                      <Badge tone={v.status === "success" ? "success" : v.status === "failed" ? "danger" : "warning"}>{v.status ?? "?"}</Badge>
                      <span>{when ? formatWhen(when) : ""}</span>
                      <span className="font-mono text-muted">{v.id}</span>
                      {v.status_code !== undefined && <span>HTTP {v.status_code}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>
        </>
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
    </div>
  );
}
