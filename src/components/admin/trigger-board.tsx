"use client";

import { useState } from "react";
import { LuArrowDown, LuArrowUp, LuCopy, LuDownload, LuEllipsis, LuGripVertical, LuListOrdered, LuPencil, LuPlus, LuPower, LuPowerOff, LuSearch, LuTrash2 } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem } from "@/components/ui/menu";
import type { TriggerLayout } from "@/lib/admin/api";
import type { Definitions } from "@/lib/admin/rules/definitions";
import { describeRule, ruleSearchText } from "@/lib/admin/rules/describe";
import { getActions, getConditions } from "@/lib/admin/rules/model";
import { buildLayout, groupTriggers, moveItem, type Column } from "@/lib/admin/rules/layout";
import { control } from "./controls";
import { Modal } from "./overlay";
import type { Item } from "./use-admin";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const date = (v: unknown) => (typeof v === "string" ? new Date(v).toLocaleDateString("pt-BR") : "—");

function NameModal({ title, initial, onClose, onSave }: { title: string; initial: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <Modal title={title} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!name.trim() || name === initial} onClick={() => onSave(name.trim())}>Revisar</Button></>}>
      <label className="block space-y-1 text-sm font-semibold">
        Nome da categoria
        <input data-autofocus className={control} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
    </Modal>
  );
}

export type TriggerBoardProps = {
  categories: Item[];
  triggers: Item[];
  definitions: Definitions | undefined;
  canWrite: boolean;
  truncated: boolean;
  onNew: () => void;
  onOpen: (t: Item) => void;
  onClone: (t: Item) => void;
  onToggle: (t: Item) => void;
  onDelete: (t: Item) => void;
  onBulk: (op: "activate" | "deactivate" | "delete", items: Item[]) => void;
  onExport: (items: Item[]) => void;
  onSaveLayout: (layout: TriggerLayout, before: Column[], after: Column[]) => void;
  onCategory: (action: { type: "create"; name: string } | { type: "rename"; category: Item; name: string } | { type: "delete"; category: Item }) => void;
};

/** Gatilhos agrupados por categoria, na ordem de execução; modo "Organizar" para reordenar e mover. */
export function TriggerBoard(p: TriggerBoardProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Column[] | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ category: Item | null } | null>(null);

  const original = groupTriggers(p.categories, p.triggers);
  const columns = draft ?? original;
  const q = search.trim().toLowerCase();
  const matches = (t: Item) =>
    (!status || String(t.active) === status) &&
    (!q || String(t.title).toLowerCase().includes(q) || String(t.id) === q || ruleSearchText(t, "triggers", p.definitions).includes(q));
  const organizing = draft !== null;
  const shown = p.triggers.filter(matches);
  const picked = p.triggers.filter((t) => selected.has(String(t.id)));

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const layout = draft ? buildLayout(original, draft) : null;
  const changed = Boolean(layout && (layout.categories.length || layout.triggers.length));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {organizing ? (
          <>
            <p className="min-w-48 flex-1 text-sm text-muted">Arraste os gatilhos (ou use as setas e o seletor de categoria) e salve.</p>
            <Button disabled={!changed} onClick={() => p.onSaveLayout(layout!, original, draft!)}>Salvar posição</Button>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
          </>
        ) : (
          <>
            <div className="relative min-w-48 flex-1">
              <LuSearch aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input type="search" className={`${control} pl-9`} aria-label="Buscar em gatilhos" placeholder="Título, tag, campo, grupo…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select aria-label="Situação" className={`${control} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Situação: todos</option>
              <option value="true">Ativos</option>
              <option value="false">Inativos</option>
            </select>
            <Button variant="outline" size="sm" onClick={() => p.onExport(picked.length ? picked : shown)}><LuDownload aria-hidden className="size-4" /> Exportar JSON</Button>
            {p.canWrite && (
              <>
                <Button variant="outline" size="sm" disabled={p.truncated} onClick={() => { setSearch(""); setStatus(""); setDraft(original); }}><LuListOrdered aria-hidden className="size-4" /> Organizar</Button>
                <Button variant="outline" size="sm" onClick={() => setNaming({ category: null })}><LuPlus aria-hidden className="size-4" /> Categoria</Button>
                <Button size="sm" onClick={p.onNew}><LuPlus aria-hidden className="size-4" /> Novo</Button>
              </>
            )}
          </>
        )}
      </div>

      {!organizing && selected.size > 0 && (
        <div role="region" aria-label="Ações em lote" className="flex flex-wrap items-center gap-2 rounded-lg bg-sel-bg px-3 py-2 text-sm">
          <b>{plural(selected.size, "selecionado", "selecionados")}</b>
          {p.canWrite && (
            <>
              <Button size="sm" variant="outline" onClick={() => p.onBulk("activate", picked)}><LuPower aria-hidden className="size-4" /> Ativar</Button>
              <Button size="sm" variant="outline" onClick={() => p.onBulk("deactivate", picked)}><LuPowerOff aria-hidden className="size-4" /> Desativar</Button>
              <Button size="sm" variant="outline" className="text-danger-fg" onClick={() => p.onBulk("delete", picked)}><LuTrash2 aria-hidden className="size-4" /> Excluir</Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
        </div>
      )}

      {columns.map((col, ci) => {
        const list = organizing ? col.triggers : col.triggers.filter(matches);
        if (!organizing && (q || status) && list.length === 0) return null;
        const category = p.categories.find((c) => String(c.id) === col.id);
        return (
          <section
            key={col.id} aria-label={`Categoria ${col.name}`} className="rounded-xl border border-line bg-surface"
            onDragOver={(e) => organizing && e.preventDefault()}
            onDrop={() => { if (draft && drag) setDraft(moveItem(draft, drag, col.id, col.triggers.length)); setDrag(null); }}
          >
            <header className="flex items-center gap-2 border-b border-line bg-surface-2 px-3 py-1.5">
              <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{col.name} <span className="font-normal text-muted">({list.length})</span></h2>
              {organizing && category && (
                <>
                  <Button variant="ghost" size="sm" aria-label={`Subir categoria ${col.name}`} disabled={ci === 0} onClick={() => setDraft(swap(columns, ci, ci - 1))}><LuArrowUp aria-hidden className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label={`Descer categoria ${col.name}`} disabled={ci === columns.length - 1 || !p.categories.some((c) => String(c.id) === columns[ci + 1].id)} onClick={() => setDraft(swap(columns, ci, ci + 1))}><LuArrowDown aria-hidden className="size-4" /></Button>
                </>
              )}
              {!organizing && category && p.canWrite && (
                <>
                  <Button variant="ghost" size="sm" aria-label={`Renomear categoria ${col.name}`} onClick={() => setNaming({ category })}><LuPencil aria-hidden className="size-4" /></Button>
                  <Button
                    variant="ghost" size="sm" aria-label={`Excluir categoria ${col.name}`} disabled={col.triggers.length > 0}
                    title={col.triggers.length > 0 ? "Mova os gatilhos antes de excluir a categoria" : undefined}
                    onClick={() => p.onCategory({ type: "delete", category })}
                  ><LuTrash2 aria-hidden className="size-4" /></Button>
                </>
              )}
            </header>
            {list.length === 0 && <p className="p-3 text-sm text-muted">Nenhum gatilho.</p>}
            <ol className="divide-y divide-line">
              {list.map((t, i) => {
                const id = String(t.id);
                const title = String(t.title);
                const c = getConditions(t, "triggers");
                return (
                  <li
                    key={id} className="flex items-start gap-2 px-3 py-2" draggable={organizing}
                    onDragStart={() => setDrag(id)}
                    onDrop={(e) => { if (draft && drag) { e.stopPropagation(); setDraft(moveItem(draft, drag, col.id, i)); setDrag(null); } }}
                  >
                    {organizing ? (
                      <LuGripVertical aria-hidden className="mt-2 size-4 shrink-0 cursor-grab text-muted" />
                    ) : (
                      <input type="checkbox" aria-label={`Selecionar ${title}`} className="mt-1.5 size-4 shrink-0 accent-[#4C5FD5]" checked={selected.has(id)} onChange={() => toggle(id)} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted">{i + 1}.</span>
                        {organizing ? <span className="text-sm font-medium">{title}</span> : (
                          <button type="button" onClick={() => p.onOpen(t)} className="rounded text-left text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none">{title}</button>
                        )}
                        <Badge tone={t.active ? "success" : "neutral"}>{t.active ? "Ativo" : "Inativo"}</Badge>
                      </div>
                      {!organizing && <p className="line-clamp-2 text-xs text-muted">{describeRule(t, "triggers", p.definitions)}</p>}
                      <p className="text-xs text-muted">
                        {plural(c.all.length + c.any.length, "condição", "condições")} · {plural(getActions(t).length, "ação", "ações")} · atualizado em {date(t.updated_at)}
                      </p>
                    </div>
                    {organizing ? (
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" aria-label={`Subir ${title}`} disabled={i === 0} onClick={() => setDraft(moveItem(columns, id, col.id, i - 1))}><LuArrowUp aria-hidden className="size-4" /></Button>
                        <Button variant="ghost" size="sm" aria-label={`Descer ${title}`} disabled={i === list.length - 1} onClick={() => setDraft(moveItem(columns, id, col.id, i + 1))}><LuArrowDown aria-hidden className="size-4" /></Button>
                        <select aria-label={`Categoria de ${title}`} className={`${control} !w-40`} value={col.id} onChange={(e) => setDraft(moveItem(columns, id, e.target.value, Number.MAX_SAFE_INTEGER))}>
                          {columns.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                        </select>
                      </div>
                    ) : (
                      <Menu
                        align="right"
                        trigger={({ props }) => (
                          <button type="button" aria-label={`Ações de ${title}`} className="flex size-10 items-center justify-center rounded-lg hover:bg-chip focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none" {...props}>
                            <LuEllipsis aria-hidden className="size-5" />
                          </button>
                        )}
                      >
                        <MenuItem onSelect={() => p.onOpen(t)}>{p.canWrite ? "Abrir / editar" : "Ver detalhes"}</MenuItem>
                        {p.canWrite && (
                          <>
                            <MenuItem onSelect={() => p.onClone(t)}><LuCopy aria-hidden className="size-4" /> Clonar</MenuItem>
                            <MenuItem onSelect={() => p.onToggle(t)}>{t.active ? <><LuPowerOff aria-hidden className="size-4" /> Desativar</> : <><LuPower aria-hidden className="size-4" /> Ativar</>}</MenuItem>
                            <MenuItem onSelect={() => p.onDelete(t)}><LuTrash2 aria-hidden className="size-4 text-danger-fg" /> <span className="text-danger-fg">Excluir</span></MenuItem>
                          </>
                        )}
                      </Menu>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {(q || status) && shown.length === 0 && <p role="status" className="text-sm text-muted">Nenhum gatilho encontrado.</p>}

      {naming && (
        <NameModal
          title={naming.category ? "Renomear categoria" : "Nova categoria"} initial={String(naming.category?.name ?? "")} onClose={() => setNaming(null)}
          onSave={(name) => { p.onCategory(naming.category ? { type: "rename", category: naming.category, name } : { type: "create", name }); setNaming(null); }}
        />
      )}
    </div>
  );
}

function swap<T>(list: T[], a: number, b: number) {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}
