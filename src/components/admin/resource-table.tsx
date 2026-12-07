"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  LuArrowDown, LuArrowUp, LuArrowUpDown, LuChevronLeft, LuChevronRight, LuColumns3, LuCopy, LuDownload, LuEllipsis,
  LuListOrdered, LuPlus, LuPower, LuPowerOff, LuSearch, LuTrash2,
} from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuItem, MenuLabel } from "@/components/ui/menu";
import type { Column, FilterDef, ResourceDef } from "@/lib/admin/resources";
import { cn } from "@/lib/utils";
import { getByPath, itemTitle, type Item } from "./use-admin";

const PAGE_SIZE = 25;

const idOf = (def: ResourceDef, item: Item) => String(getByPath(item, def.idKey) ?? "");
const isOn = (def: ResourceDef, item: Item) => Boolean(def.active) && getByPath(item, def.active!.key) === def.active!.on;

function CellValue({ col, value }: { col: Column; value: unknown }) {
  if (value === null || value === undefined || value === "") return <span className="text-muted">—</span>;
  if (col.kind === "bool") return value ? <Badge tone="success">Sim</Badge> : <Badge tone="neutral">Não</Badge>;
  if (col.kind === "date") {
    const d = new Date(String(value));
    return <span className="whitespace-nowrap">{Number.isNaN(+d) ? String(value) : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>;
  }
  if (col.kind === "id") return <span className="font-mono text-xs text-muted">{String(value)}</span>;
  if (typeof value === "boolean") return <Badge tone={value ? "success" : "neutral"}>{value ? "Sim" : "Não"}</Badge>;
  if (Array.isArray(value)) return <span>{value.join(", ")}</span>;
  if (typeof value === "object") return <span className="font-mono text-xs">{JSON.stringify(value).slice(0, 60)}</span>;
  return <span className="line-clamp-2 break-words">{String(value)}</span>;
}

function toggled(s: Set<string>, key: string) {
  const n = new Set(s);
  if (n.has(key)) n.delete(key);
  else n.add(key);
  return n;
}

const sortValue = (v: unknown) => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : String(v ?? "").toLowerCase());

export function ResourceTable({
  def, items, canWrite, onOpen, onNew, onClone, onToggle, onDelete, onBulk, onExport, onReorder, summary, searchText, extraColumns = [], extraFilters = [], serverSearch = false,
}: {
  /** A busca é feita por quem usa a tabela (a daqui é escondida). */
  serverSearch?: boolean;
  /** Texto sob o título (a regra em português). */
  summary?: (item: Item) => string;
  /** Busca adicional (dentro de condições/ações). */
  searchText?: (item: Item) => string;
  extraColumns?: { key: string; label: string; render: (item: Item) => ReactNode }[];
  extraFilters?: (FilterDef & { get: (item: Item) => string })[];
  def: ResourceDef;
  items: Item[];
  canWrite: boolean;
  onOpen: (item: Item) => void;
  onNew: () => void;
  onClone: (item: Item) => void;
  onToggle: (item: Item) => void;
  onDelete: (item: Item) => void;
  onBulk: (op: "activate" | "deactivate" | "delete", items: Item[]) => void;
  onExport: (items: Item[]) => void;
  onReorder: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const visibleCols = def.columns.filter((c) => !hidden.has(c.key));
  const canEditRows = canWrite && !def.readOnly;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items.filter((it) => {
      for (const [k, v] of Object.entries(filters)) {
        const extra = extraFilters.find((f) => f.key === k);
        if (v && (extra ? extra.get(it) : String(getByPath(it, k))) !== v) return false;
      }
      if (!q) return true;
      if (def.searchKeys.some((k) => String(getByPath(it, k) ?? "").toLowerCase().includes(q)) || idOf(def, it) === q) return true;
      return Boolean(searchText?.(it).includes(q));
    });
    if (sort) {
      list = [...list].sort((a, b) => {
        const x = sortValue(getByPath(a, sort.key)), y = sortValue(getByPath(b, sort.key));
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === "asc" ? 1 : -1);
      });
    }
    return list;
  }, [items, search, filters, sort, def, searchText, extraFilters]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const rows = filtered.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const selectedItems = items.filter((it) => selected.has(idOf(def, it)));
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(idOf(def, r)));

  const togglePage = () =>
    setSelected((s) => {
      const n = new Set(s);
      for (const r of rows) {
        if (allOnPage) n.delete(idOf(def, r));
        else n.add(idOf(def, r));
      }
      return n;
    });
  const toggleSort = (key: string) => setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className={serverSearch ? "hidden" : "relative min-w-48 flex-1"}>
          <LuSearch aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} aria-label={`Buscar em ${def.label}`}
            placeholder={`Buscar em ${def.label.toLowerCase()}…`}
            className="min-h-11 w-full rounded-lg border border-line bg-surface py-2 pr-3 pl-9 text-base text-text placeholder:text-muted focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm md:min-h-10"
          />
        </div>
        {[...def.filters, ...extraFilters].map((f) => (
          <select
            key={f.key} aria-label={f.label} value={filters[f.key] ?? ""} onChange={(e) => { setFilters((s) => ({ ...s, [f.key]: e.target.value })); setPage(0); }}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm md:min-h-10"
          >
            <option value="">{f.label}: todos</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
        <Menu
          align="right"
          trigger={({ props }) => (
            <Button variant="outline" size="sm" aria-label="Configurar colunas" {...props}><LuColumns3 aria-hidden className="size-4" /> <span className="max-sm:hidden">Colunas</span></Button>
          )}
        >
          <MenuLabel>Colunas visíveis</MenuLabel>
          {def.columns.map((c) => (
            <label key={c.key} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm hover:bg-chip md:min-h-9">
              <input
                type="checkbox" className="size-4 accent-[#4C5FD5]" checked={!hidden.has(c.key)}
                onChange={() => setHidden((s) => toggled(s, c.key))}
              />
              {c.label}
            </label>
          ))}
        </Menu>
        <Button variant="outline" size="sm" onClick={() => onExport(selectedItems.length ? selectedItems : filtered)}>
          <LuDownload aria-hidden className="size-4" /> <span className="max-sm:hidden">Exportar JSON</span>
        </Button>
        {canEditRows && def.endpoints.reorder && (
          <Button variant="outline" size="sm" onClick={onReorder}><LuListOrdered aria-hidden className="size-4" /> <span className="max-sm:hidden">Reordenar</span></Button>
        )}
        {canEditRows && def.endpoints.create && (
          <Button size="sm" onClick={onNew}><LuPlus aria-hidden className="size-4" /> Novo</Button>
        )}
      </div>

      {selected.size > 0 && (
        <div role="region" aria-label="Ações em lote" className="flex flex-wrap items-center gap-2 rounded-lg bg-sel-bg px-3 py-2 text-sm">
          <b>{selected.size} {selected.size === 1 ? "selecionado" : "selecionados"}</b>
          {canEditRows && def.endpoints.bulkUpdate && def.active && (
            <>
              <Button size="sm" variant="outline" onClick={() => onBulk("activate", selectedItems)}><LuPower aria-hidden className="size-4" /> Ativar</Button>
              <Button size="sm" variant="outline" onClick={() => onBulk("deactivate", selectedItems)}><LuPowerOff aria-hidden className="size-4" /> Desativar</Button>
            </>
          )}
          {canEditRows && def.endpoints.bulkDelete && (
            <Button size="sm" variant="outline" className="text-danger-fg" onClick={() => onBulk("delete", selectedItems)}><LuTrash2 aria-hidden className="size-4" /> Excluir</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState title={items.length === 0 ? `Nenhum item em ${def.label.toLowerCase()}` : "Nada encontrado"} description={items.length === 0 ? undefined : "Ajuste a busca ou os filtros."} />
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] border-collapse text-sm">
            <caption className="sr-only">{def.label}</caption>
            <thead>
              <tr className="border-b border-line bg-surface-2 text-left text-xs text-muted">
                <th scope="col" className="w-10 px-3 py-2">
                  <input type="checkbox" aria-label="Selecionar todos desta página" className="size-4 accent-[#4C5FD5]" checked={allOnPage} onChange={togglePage} />
                </th>
                {visibleCols.map((c) => {
                  const s = sort?.key === c.key ? sort.dir : null;
                  return (
                    <th key={c.key} scope="col" aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : "none"} className="px-3 py-2 font-semibold">
                      <button type="button" onClick={() => toggleSort(c.key)} className="flex min-h-9 items-center gap-1 rounded focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none">
                        {c.label}
                        {s === "asc" ? <LuArrowUp aria-hidden className="size-3.5" /> : s === "desc" ? <LuArrowDown aria-hidden className="size-3.5" /> : <LuArrowUpDown aria-hidden className="size-3.5 opacity-40" />}
                      </button>
                    </th>
                  );
                })}
                {extraColumns.map((c) => <th key={c.key} scope="col" className="px-3 py-2 font-semibold">{c.label}</th>)}
                <th scope="col" className="w-12 px-3 py-2"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((it) => {
                const id = idOf(def, it);
                const title = itemTitle(it, def.titleKey, def.idKey);
                return (
                  <tr key={id} className={cn("border-b border-line last:border-0 hover:bg-surface-2", selected.has(id) && "bg-sel-bg")}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox" aria-label={`Selecionar ${title}`} className="size-4 accent-[#4C5FD5]" checked={selected.has(id)}
                        onChange={() => setSelected((s) => toggled(s, id))}
                      />
                    </td>
                    {visibleCols.map((c, i) => (
                      <td key={c.key} className={cn("max-w-[22rem] px-3 py-2 align-top", summary && c.key === def.titleKey && "min-w-64")}>
                        {i === 0 || c.key === def.titleKey ? (
                          <button type="button" onClick={() => onOpen(it)} className="rounded text-left font-medium text-text hover:underline focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none">
                            <CellValue col={c} value={getByPath(it, c.key)} />
                          </button>
                        ) : (
                          <CellValue col={c} value={getByPath(it, c.key)} />
                        )}
                        {summary && c.key === def.titleKey && <span className="line-clamp-2 block text-xs text-muted">{summary(it)}</span>}
                      </td>
                    ))}
                    {extraColumns.map((c) => <td key={c.key} className="px-3 py-2 align-top whitespace-nowrap">{c.render(it)}</td>)}
                    <td className="px-2 py-1 text-right">
                      <Menu
                        align="right"
                        trigger={({ props }) => (
                          <button type="button" aria-label={`Ações de ${title}`} className="flex size-10 items-center justify-center rounded-lg hover:bg-chip focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none" {...props}>
                            <LuEllipsis aria-hidden className="size-5" />
                          </button>
                        )}
                      >
                        <MenuItem onSelect={() => onOpen(it)}>{canEditRows && def.endpoints.update ? "Abrir / editar" : "Ver detalhes"}</MenuItem>
                        {canEditRows && def.canClone && def.endpoints.create && (
                          <MenuItem onSelect={() => onClone(it)}><LuCopy aria-hidden className="size-4" /> Clonar</MenuItem>
                        )}
                        {canEditRows && def.active && def.endpoints.update && (
                          <MenuItem onSelect={() => onToggle(it)}>
                            {isOn(def, it) ? <><LuPowerOff aria-hidden className="size-4" /> Desativar</> : <><LuPower aria-hidden className="size-4" /> Ativar</>}
                          </MenuItem>
                        )}
                        {canEditRows && def.endpoints.delete && (
                          <MenuItem onSelect={() => onDelete(it)}><LuTrash2 aria-hidden className="size-4 text-danger-fg" /> <span className="text-danger-fg">Excluir</span></MenuItem>
                        )}
                      </Menu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span role="status">{filtered.length} de {items.length} {items.length === 1 ? "item" : "itens"}</span>
        {pages > 1 && (
          <nav aria-label="Paginação" className="flex items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Página anterior" disabled={cur === 0} onClick={() => setPage(cur - 1)}><LuChevronLeft aria-hidden className="size-4" /></Button>
            <span>Página {cur + 1} de {pages}</span>
            <Button variant="outline" size="sm" aria-label="Próxima página" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}><LuChevronRight aria-hidden className="size-4" /></Button>
          </nav>
        )}
      </div>
    </div>
  );
}
