/** JSON estável (chaves ordenadas) para comparar antes/depois sem ruído de ordem. */
export function stableStringify(value: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sort)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])]))
    : v;
  return JSON.stringify(sort(value) ?? null, null, 2);
}

export type DiffRow = { kind: "same" | "changed" | "added" | "removed"; left: string | null; right: string | null };

const MAX_LCS = 1500;

/** Diff linha a linha (LCS) em linhas lado a lado. `changed` = linha removida e adicionada na mesma posição. */
export function diffJson(before: unknown, after: unknown): { rows: DiffRow[]; changes: number } {
  const a = stableStringify(before).split("\n");
  const b = stableStringify(after).split("\n");
  const rows: DiffRow[] = [];

  let ops: ("=" | "-" | "+")[];
  if (a.length > MAX_LCS || b.length > MAX_LCS) {
    // Arquivos enormes: sem LCS (O(n·m)); mostra tudo como trocado quando diferem.
    ops = [...a.map(() => "-" as const), ...b.map(() => "+" as const)];
  } else {
    const n = a.length, m = b.length;
    const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push("="); i++; j++; }
      else if (lcs[i + 1][j] >= lcs[i][j + 1]) { ops.push("-"); i++; }
      else { ops.push("+"); j++; }
    }
    while (i < n) { ops.push("-"); i++; }
    while (j < m) { ops.push("+"); j++; }
  }

  let ia = 0, ib = 0, k = 0;
  while (k < ops.length) {
    if (ops[k] === "=") { rows.push({ kind: "same", left: a[ia++], right: b[ib++] }); k++; continue; }
    const removed: string[] = [], added: string[] = [];
    while (k < ops.length && ops[k] !== "=") { if (ops[k] === "-") removed.push(a[ia++]); else added.push(b[ib++]); k++; }
    const paired = Math.min(removed.length, added.length);
    for (let x = 0; x < paired; x++) rows.push({ kind: "changed", left: removed[x], right: added[x] });
    for (let x = paired; x < removed.length; x++) rows.push({ kind: "removed", left: removed[x], right: null });
    for (let x = paired; x < added.length; x++) rows.push({ kind: "added", left: null, right: added[x] });
  }
  return { rows, changes: rows.filter((r) => r.kind !== "same").length };
}
