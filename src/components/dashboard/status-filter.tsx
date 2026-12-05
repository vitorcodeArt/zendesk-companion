"use client";

import type { StatusOption } from "@/lib/dashboard/derive";
import { cn } from "@/lib/utils";

const chip =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-150 " +
  "max-sm:min-h-11 focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none";

/** Chips de status (seleção múltipla). Nenhum selecionado = todos. */
export function StatusFilter({
  options,
  selected,
  onChange,
}: {
  options: StatusOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  if (options.length <= 1) return null; // com um único status não há o que filtrar
  const toggle = (key: string) =>
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  return (
    <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-1.5">
      <button
        type="button"
        aria-pressed={selected.length === 0}
        onClick={() => onChange([])}
        className={cn(chip, selected.length === 0 ? "border-sel-ring bg-sel-bg text-text" : "border-line bg-surface text-muted hover:text-text")}
      >
        Todos
      </button>
      {options.map((o) => {
        const on = selected.includes(o.key);
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(o.key)}
            className={cn(chip, on ? "border-sel-ring bg-sel-bg text-text" : "border-line bg-surface text-muted hover:text-text")}
          >
            {o.label}
            <span className="tabular-nums opacity-80">{o.count}</span>
          </button>
        );
      })}
    </div>
  );
}
