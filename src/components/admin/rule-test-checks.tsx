"use client";

import { LuCircleCheck, LuCircleHelp, LuCircleX } from "react-icons/lu";
import type { CheckedRow } from "@/lib/admin/rules/simulate";
import { cn } from "@/lib/utils";

/** Lista de condições com o resultado de cada uma. */
const OUTCOMES = {
  pass: { Icon: LuCircleCheck, label: "Passa", cls: "text-success-fg" },
  fail: { Icon: LuCircleX, label: "Não passa", cls: "text-danger-fg" },
  unknown: { Icon: LuCircleHelp, label: "?", cls: "text-warning-fg" },
} as const;

export function Checks({ title, rows, text }: { title: string; rows: CheckedRow[]; text: (r: CheckedRow) => string }) {
  if (!rows.length) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold text-muted">{title}</h4>
      <ul className="space-y-1">
        {rows.map((r, i) => {
          const { Icon, label, cls } = OUTCOMES[r.outcome];
          return (
            <li key={i} className="flex items-start gap-2 text-sm">
              <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", cls)} />
              <span className="sr-only">{label}:</span>
              <span className="min-w-0 break-words first-letter:uppercase">{text(r)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
