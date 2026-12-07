"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuSearch, LuTrash2, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Member } from "@/lib/admin/composite";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import type { EditorProps } from "./rule-editors";
import { Check } from "./ticket-editors";
import { adminFetch, useResourceList, type Item } from "./use-admin";

type Props = Pick<EditorProps, "resource" | "draft" | "onChange" | "disabled" | "itemId">;

/** Lista de textos (domínios, tags) como etiquetas. */
function Chips({ label, values, disabled, onChange }: { label: string; values: string[]; disabled: boolean; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const next = text.split(/[\s,;]+/).filter((v) => v && !values.includes(v));
    if (next.length) onChange([...values, ...next]);
    setText("");
  };
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span key={v} className="flex items-center gap-1 rounded-md bg-chip py-0.5 pr-1 pl-2 text-sm">
            {v}
            {!disabled && (
              <button type="button" aria-label={`Remover ${v}`} className="rounded p-1 hover:bg-line" onClick={() => onChange(values.filter((x) => x !== v))}><LuX aria-hidden className="size-3" /></button>
            )}
          </span>
        ))}
        {!values.length && <span className="text-sm text-muted">Nenhum.</span>}
      </div>
      {!disabled && (
        <input
          aria-label={`Adicionar em ${label}`} placeholder="Digite e pressione Enter" className={control} value={text} onChange={(e) => setText(e.target.value)} onBlur={add}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        />
      )}
    </fieldset>
  );
}

/** Valores dos campos personalizados (usuário ou organização), conforme as definições da instância. */
function CustomValues({ resource, valuesKey, draft, onChange, disabled }: Props & { valuesKey: "user_fields" | "organization_fields" }) {
  const { connectionId } = useAdmin();
  const defs = useResourceList(connectionId, valuesKey === "user_fields" ? "user-fields" : "organization-fields");
  const values = (draft[valuesKey] ?? {}) as Item;
  const fields = (defs.data?.items ?? []).filter((f) => f.active !== false && !f.system);
  const set = (key: string, v: unknown) => onChange({ ...draft, [valuesKey]: { ...values, [key]: v } });
  if (!fields.length) return null;
  return (
    <fieldset className="space-y-3 rounded-xl border border-line p-3" data-resource={resource}>
      <legend className="px-1 text-sm font-bold">Campos personalizados</legend>
      {fields.map((f) => {
        const key = String(f.key);
        const type = String(f.type);
        const value = values[key];
        const options = (f.custom_field_options ?? []) as { name: string; value: string }[];
        if (type === "checkbox") return <Check key={key} label={String(f.title)} checked={value === true} disabled={disabled} onChange={(v) => set(key, v)} />;
        return (
          <label key={key} className="block space-y-1 text-sm font-semibold">
            {String(f.title)}
            {type === "dropdown" ? (
              <select className={control} disabled={disabled} value={String(value ?? "")} onChange={(e) => set(key, e.target.value || null)}>
                <option value="">—</option>
                {options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}
              </select>
            ) : type === "multiselect" ? (
              <span className="block font-normal">
                {options.map((o) => {
                  const list = Array.isArray(value) ? (value as string[]) : [];
                  return <Check key={o.value} label={o.name} checked={list.includes(o.value)} disabled={disabled} onChange={(on) => set(key, on ? [...list, o.value] : list.filter((x) => x !== o.value))} />;
                })}
              </span>
            ) : (
              <input
                className={control} disabled={disabled} type={type === "date" ? "date" : type === "integer" || type === "decimal" ? "number" : "text"}
                value={String(value ?? "").slice(0, type === "date" ? 10 : undefined)}
                onChange={(e) => set(key, e.target.value === "" ? null : type === "integer" || type === "decimal" ? Number(e.target.value) : e.target.value)}
              />
            )}
          </label>
        );
      })}
    </fieldset>
  );
}

type Found = { id: number; name: string; email: string; role: string };

/** Busca usuários na Zendesk para adicionar como membros. */
function UserPicker({ agentsOnly, exclude, onPick }: { agentsOnly: boolean; exclude: number[]; onPick: (u: Found) => void }) {
  const { connectionId } = useAdmin();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const q = useQuery({
    queryKey: ["admin", connectionId, "user-picker", query, agentsOnly],
    enabled: query.length > 1,
    queryFn: () => adminFetch<{ users: Found[] }>(connectionId, `users?query=${encodeURIComponent(query)}${agentsOnly ? "&role=agent&role=admin" : ""}`),
    retry: false,
  });
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          aria-label="Buscar usuário para adicionar" placeholder={agentsOnly ? "Buscar agente por nome ou e-mail" : "Buscar usuário por nome ou e-mail"} className={control}
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setQuery(text.trim()); } }}
        />
        <Button variant="outline" onClick={() => setQuery(text.trim())} disabled={text.trim().length < 2}><LuSearch aria-hidden className="size-4" /> Buscar</Button>
      </div>
      {q.isError && <p role="alert" className="text-sm text-danger-fg">{q.error.message}</p>}
      {q.data && (
        <ul className="max-h-40 overflow-y-auto rounded-lg border border-line text-sm" aria-label="Usuários encontrados">
          {q.data.users.filter((u) => !exclude.includes(u.id)).map((u) => (
            <li key={u.id} className="flex items-center gap-2 px-3 py-1">
              <span className="min-w-0 flex-1 truncate">{u.name} <span className="text-muted">{u.email}</span></span>
              <Button variant="outline" size="sm" aria-label={`Adicionar ${u.name}`} onClick={() => onPick(u)}>Adicionar</Button>
            </li>
          ))}
          {q.data.users.length === 0 && <li className="px-3 py-2 text-muted">Ninguém encontrado.</li>}
        </ul>
      )}
    </div>
  );
}

/** Membros de um grupo (agentes) ou de uma organização. */
function Members({ resource, draft, onChange, disabled }: Props) {
  const isGroup = resource === "groups";
  const members = (draft.members ?? []) as Member[];
  const set = (next: Member[]) => onChange({ ...draft, members: [...next].sort((a, b) => a.user_id - b.user_id) });
  const defaultLabel = isGroup ? "grupo padrão" : "organização padrão";
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{isGroup ? "Agentes do grupo" : "Membros"} ({members.length})</legend>
      <ul className="max-h-72 divide-y divide-line overflow-y-auto">
        {members.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-1">
            <span className="min-w-0 flex-1 truncate text-sm">{m.name ?? `Usuário ${m.user_id}`}</span>
            {/* o padrão só muda marcando outro grupo/organização: não há "desmarcar" na API */}
            <Check label={defaultLabel} checked={m.default} disabled={disabled || m.default} onChange={(v) => set(members.map((x) => (x.user_id === m.user_id ? { ...x, default: v } : x)))} />
            {!disabled && <Button variant="ghost" size="sm" aria-label={`Remover ${m.name ?? m.user_id}`} onClick={() => set(members.filter((x) => x.user_id !== m.user_id))}><LuTrash2 aria-hidden className="size-4" /></Button>}
          </li>
        ))}
      </ul>
      {!disabled && <UserPicker agentsOnly={isGroup} exclude={members.map((m) => m.user_id)} onPick={(u) => set([...members, { user_id: u.id, name: u.name, default: false }])} />}
    </fieldset>
  );
}

export function OrganizationEditor(props: Props) {
  const { draft, onChange, disabled } = props;
  return (
    <div className="space-y-4">
      <Chips label="Domínios" values={(draft.domain_names ?? []) as string[]} disabled={disabled} onChange={(v) => onChange({ ...draft, domain_names: v })} />
      <Chips label="Tags" values={(draft.tags ?? []) as string[]} disabled={disabled} onChange={(v) => onChange({ ...draft, tags: v })} />
      <CustomValues {...props} valuesKey="organization_fields" />
      <Members {...props} />
    </div>
  );
}

export const GroupEditor = (props: Props) => <Members {...props} />;

function Memberships({ label, resource, selected, disabled, onChange }: { label: string; resource: "groups" | "organizations"; selected: number[]; disabled: boolean; onChange: (v: number[]) => void }) {
  const { connectionId } = useAdmin();
  const list = useResourceList(connectionId, resource);
  const [filter, setFilter] = useState("");
  const items = list.data?.items ?? [];
  const known = new Set(items.map((i) => Number(i.id)));
  const all = [...selected.filter((id) => !known.has(id)).map((id) => ({ id, name: `ID ${id}` })), ...items];
  return (
    <fieldset className="space-y-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-bold">{label} ({selected.length})</legend>
      <input aria-label={`Filtrar ${label.toLowerCase()}`} placeholder="Filtrar…" className={control} value={filter} onChange={(e) => setFilter(e.target.value)} />
      <div className="max-h-40 overflow-y-auto">
        {all.filter((i) => String(i.name).toLowerCase().includes(filter.toLowerCase())).map((i) => {
          const id = Number(i.id);
          return <Check key={id} label={String(i.name)} checked={selected.includes(id)} disabled={disabled} onChange={(on) => onChange((on ? [...selected, id] : selected.filter((x) => x !== id)).sort((a, b) => a - b))} />;
        })}
      </div>
      {list.data?.truncated && <p className="text-xs text-muted">A lista foi truncada; para outras opções, edite pelo grupo ou organização.</p>}
    </fieldset>
  );
}

export function UserEditor(props: Props) {
  const { draft, onChange, disabled, itemId } = props;
  const { connectionId, zendeskUserId } = useAdmin();
  const roles = useResourceList(connectionId, "roles");
  const groups = useResourceList(connectionId, "groups");
  const set = (patch: Item) => onChange({ ...draft, ...patch });
  const role = String(draft.role ?? "end-user");
  const staff = role !== "end-user";
  const groupIds = (draft.group_ids ?? []) as number[];
  const identities = (draft.identities ?? []) as { type: string; value: string; primary?: boolean; verified?: boolean }[];
  return (
    <div className="space-y-4">
      {itemId === null && (
        <label className="block space-y-1 text-sm font-semibold">
          E-mail *
          <input type="email" className={control} disabled={disabled} value={String(draft.email ?? "")} onChange={(e) => set({ email: e.target.value })} />
        </label>
      )}
      {itemId === zendeskUserId && itemId !== null && <p role="status" className="rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">Este é o seu próprio usuário. Mudar o papel pode tirar seu acesso à administração.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-semibold">
          Papel
          <select className={control} disabled={disabled} value={role} onChange={(e) => set({ role: e.target.value, ...(e.target.value !== "agent" && "custom_role_id" in draft ? { custom_role_id: null } : {}) })}>
            <option value="end-user">Cliente (end-user)</option>
            <option value="agent">Agente</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        {role === "agent" && (roles.data?.items.length ?? 0) > 0 && (
          <label className="space-y-1 text-sm font-semibold">
            Função personalizada
            <select className={control} disabled={disabled} value={String(draft.custom_role_id ?? "")} onChange={(e) => set({ custom_role_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Nenhuma</option>
              {roles.data!.items.map((r) => <option key={String(r.id)} value={String(r.id)}>{String(r.name)}</option>)}
            </select>
          </label>
        )}
      </div>
      {itemId !== null && (
        <>
          <Check label="Suspenso (não consegue entrar nem abrir tickets)" checked={Boolean(draft.suspended)} disabled={disabled} onChange={(v) => set({ suspended: v })} />
          {identities.length > 0 && (
            <fieldset className="rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-bold">Identidades (somente leitura)</legend>
              <ul className="space-y-1 text-sm">
                {identities.map((i) => (
                  <li key={`${i.type}:${i.value}`} className="flex flex-wrap items-center gap-2">
                    <span className="text-muted">{i.type}</span> {i.value}
                    {i.primary && <Badge tone="info">principal</Badge>}
                    {i.verified === false && <Badge tone="warning">não verificada</Badge>}
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {staff && (
            <>
              <Memberships label="Grupos" resource="groups" selected={groupIds} disabled={disabled} onChange={(v) => set({ group_ids: v })} />
              {groupIds.length > 0 && (
                <label className="block space-y-1 text-sm font-semibold">
                  Grupo padrão
                  <select className={control} disabled={disabled} value={String(draft.default_group_id ?? "")} onChange={(e) => set({ default_group_id: Number(e.target.value) })}>
                    {!draft.default_group_id && <option value="">—</option>}
                    {groupIds.map((id) => <option key={id} value={id}>{String(groups.data?.items.find((g) => Number(g.id) === id)?.name ?? id)}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          <Memberships label="Organizações" resource="organizations" selected={(draft.organization_ids ?? []) as number[]} disabled={disabled} onChange={(v) => set({ organization_ids: v })} />
        </>
      )}
      <fieldset className="space-y-1">
        <Chips label="Tags" values={(draft.tags ?? []) as string[]} disabled={disabled} onChange={(v) => set({ tags: v })} />
      </fieldset>
      <CustomValues {...props} valuesKey="user_fields" />
    </div>
  );
}

const LEVELS: Record<string, string[]> = {
  ticket_access: ["all", "within-groups", "within-groups-and-public-groups", "within-organization", "assigned-only"],
  view_access: ["full", "manage-group", "manage-personal", "playonly", "readonly"],
  macro_access: ["full", "manage-group", "manage-personal", "readonly"],
  explore_access: ["full", "edit", "readonly", "none"],
  report_access: ["full", "readonly", "none"],
  manage_brands: ["all", "member", "none"],
  manage_roles: ["all-except-self", "none"],
  manage_team_members: ["all-with-self-restriction", "readonly", "none"],
  end_user_profile_access: ["full", "edit", "edit-within-org", "readonly"],
  end_user_list_access: ["full", "none"],
  user_view_access: ["full", "manage-group", "manage-personal", "readonly", "none"],
  ticket_comment_access: ["public", "none"],
  forum_access: ["full", "edit-topics", "readonly"],
};
/** A referência marca estas permissões como somente leitura. */
const FIXED = new Set(["chat_access", "group_access", "light_agent", "moderate_forums", "organization_notes_editing"]);

/** Permissões de uma função personalizada. O que não é sim/não nem nível conhecido fica na aba JSON. */
export function RoleEditor({ draft, onChange, disabled }: Props) {
  const config = (draft.configuration ?? {}) as Item;
  const set = (key: string, v: unknown) => onChange({ ...draft, configuration: { ...config, [key]: v } });
  const label = (k: string) => k.replaceAll("_", " ");
  const entries = Object.entries(config).sort(([a], [b]) => a.localeCompare(b));
  const flags = entries.filter(([, v]) => typeof v === "boolean");
  const levels = entries.filter(([k, v]) => typeof v === "string" || (v === null && k in LEVELS));
  const other = entries.filter(([k, v]) => !flags.some(([f]) => f === k) && !levels.some(([l]) => l === k) && v !== null);
  return (
    <div className="space-y-4">
      {entries.length === 0 && <p className="text-sm text-muted">Sem permissões definidas. Clone uma função existente para partir de um modelo.</p>}
      {levels.length > 0 && (
        <fieldset className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold">Níveis de acesso</legend>
          {levels.map(([k, v]) => {
            const options = LEVELS[k];
            return (
              <label key={k} className="space-y-1 text-xs text-muted">
                {label(k)}
                {options ? (
                  <select className={control} disabled={disabled || FIXED.has(k)} value={String(v ?? "")} onChange={(e) => set(k, e.target.value)}>
                    {!options.includes(String(v)) && <option value={String(v ?? "")}>{String(v ?? "—")}</option>}
                    {options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className={control} readOnly value={String(v)} />
                )}
              </label>
            );
          })}
        </fieldset>
      )}
      {flags.length > 0 && (
        <fieldset className="grid gap-x-3 rounded-xl border border-line p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold">Permissões</legend>
          {flags.map(([k, v]) => <Check key={k} label={label(k)} checked={v === true} disabled={disabled || FIXED.has(k)} onChange={(x) => set(k, x)} />)}
        </fieldset>
      )}
      {other.length > 0 && <p className="text-xs text-muted">Também há permissões detalhadas ({other.map(([k]) => label(k)).join(", ")}), editáveis na aba JSON.</p>}
    </div>
  );
}
