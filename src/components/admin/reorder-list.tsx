"use client";

import { useState } from "react";
import { LuArrowDown, LuArrowUp, LuGripVertical } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { ResourceDef } from "@/lib/admin/resources";
import { getByPath, itemTitle, type Item } from "./use-admin";

/** Reordenar por arrastar e soltar (e pelos botões subir/descer, acessíveis por teclado); salva a posição em lote. */
export function ReorderList({
  def, items, onCancel, onSave,
}: { def: ResourceDef; items: Item[]; onCancel: () => void; onSave: (orderedIds: string[]) => void }) {
  const [order, setOrder] = useState(() => items.map((i) => String(getByPath(i, def.idKey))));
  const [drag, setDrag] = useState<number | null>(null);
  const byId = new Map(items.map((i) => [String(getByPath(i, def.idKey)), i]));
  const original = items.map((i) => String(getByPath(i, def.idKey)));
  const changed = order.some((id, i) => id !== original[i]);
  const [live, setLive] = useState("");

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setOrder(next);
    setLive(`${itemTitle(byId.get(x)!, def.titleKey, def.idKey)} movido para a posição ${to + 1} de ${next.length}`);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Arraste os itens (ou use as setas) e clique em “Salvar posição”. A ordem vale para todos os itens de {def.label.toLowerCase()}.</p>
      <p className="sr-only" role="status" aria-live="polite">{live}</p>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {order.map((id, i) => {
          const it = byId.get(id)!;
          return (
            <li
              key={id} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}
              className={`flex items-center gap-2 px-3 py-1.5 ${drag === i ? "opacity-50" : ""}`}
            >
              <LuGripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-muted" />
              <span className="w-8 shrink-0 text-xs text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{itemTitle(it, def.titleKey, def.idKey)}</span>
              <span className="font-mono text-xs text-muted">{id}</span>
              <Button variant="ghost" size="sm" aria-label={`Subir ${itemTitle(it, def.titleKey, def.idKey)}`} disabled={i === 0} onClick={() => move(i, i - 1)}><LuArrowUp aria-hidden className="size-4" /></Button>
              <Button variant="ghost" size="sm" aria-label={`Descer ${itemTitle(it, def.titleKey, def.idKey)}`} disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><LuArrowDown aria-hidden className="size-4" /></Button>
            </li>
          );
        })}
      </ol>
      <div className="flex gap-2">
        <Button disabled={!changed} onClick={() => onSave(order)}>Salvar posição</Button>
        <Button variant="outline" onClick={onCancel}>Cancelar</Button>
      </div>
    </div>
  );
}
