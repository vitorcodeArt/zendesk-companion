"use client";

import { useMemo } from "react";
import { diffJson, stableStringify, type DiffRow } from "@/lib/admin/diff";
import { cn } from "@/lib/utils";

const rowCls: Record<DiffRow["kind"], { left: string; right: string }> = {
  same: { left: "", right: "" },
  changed: { left: "bg-danger-bg text-danger-fg", right: "bg-success-bg text-success-fg" },
  removed: { left: "bg-danger-bg text-danger-fg", right: "" },
  added: { left: "", right: "bg-success-bg text-success-fg" },
};

const box = "overflow-hidden rounded-lg border border-line font-mono text-xs";
const line = "px-3 py-0.5 break-all whitespace-pre-wrap";

type Props = { before: unknown; after: unknown; beforeLabel?: string; afterLabel?: string };

/**
 * Diff em JSON: lado a lado em telas largas, em uma coluna (−/+) no celular. Nada rola na horizontal.
 * Na criação ou exclusão só existe um lado, então só ele aparece.
 */
export function DiffView({ before, after, beforeLabel = "Antes", afterLabel = "Depois" }: Props) {
  const missing = before === null || before === undefined ? "before" : after === null || after === undefined ? "after" : null;
  const { rows, changes } = useMemo(() => (missing ? { rows: [], changes: 0 } : diffJson(before, after)), [before, after, missing]);

  if (missing) {
    return (
      <div className={box}>
        <p className="bg-surface-2 px-3 py-1.5 font-semibold text-muted">{missing === "before" ? afterLabel : beforeLabel}</p>
        <pre className={cn(line, "py-2", missing === "before" ? rowCls.added.right : rowCls.removed.left)}>{stableStringify(missing === "before" ? after : before)}</pre>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted" role="status">
        {changes === 0 ? "Nenhuma diferença." : `${changes} ${changes === 1 ? "linha alterada" : "linhas alteradas"}.`}
      </p>
      <div className={cn(box, "sm:hidden")}>
        <p className="bg-surface-2 px-3 py-1.5 font-semibold text-muted">− {beforeLabel} · + {afterLabel}</p>
        {rows.map((r, i) =>
          r.kind === "same" ? (
            <p key={i} className={line}>{`  ${r.left}`}</p>
          ) : (
            <div key={i}>
              {r.left !== null && <p className={cn(line, rowCls.removed.left)}>{`− ${r.left}`}</p>}
              {r.right !== null && <p className={cn(line, rowCls.added.right)}>{`+ ${r.right}`}</p>}
            </div>
          ),
        )}
      </div>
      <div className={cn(box, "hidden sm:block")}>
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">Diferenças entre {beforeLabel} e {afterLabel}</caption>
          <thead>
            <tr className="bg-surface-2 text-left text-muted">
              <th scope="col" className="w-1/2 px-3 py-1.5 font-semibold">{beforeLabel}</th>
              <th scope="col" className="w-1/2 border-l border-line px-3 py-1.5 font-semibold">{afterLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className={cn(line, rowCls[r.kind].left)}>{r.left ?? " "}</td>
                <td className={cn(line, "border-l border-line", rowCls[r.kind].right)}>{r.right ?? " "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
