import { describe, expect, it } from "vitest";
import { diffJson, stableStringify } from "../diff";
import { hasRedactions, redactSecrets } from "../changes";

describe("diff", () => {
  it("ignora a ordem das chaves", () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: 2 } })).toBe(stableStringify({ a: { c: 2, d: 1 }, b: 1 }));
    expect(diffJson({ a: 1, b: 2 }, { b: 2, a: 1 }).changes).toBe(0);
  });
  it("marca linhas alteradas, adicionadas e removidas lado a lado", () => {
    const { rows, changes } = diffJson({ title: "A", active: true, old: 1 }, { title: "B", active: true, novo: 2 });
    const kinds = rows.map((r) => r.kind);
    expect(kinds).toContain("same");
    expect(changes).toBe(rows.filter((r) => r.kind !== "same").length);
    const title = rows.find((r) => r.left?.includes('"title"'));
    expect(title).toMatchObject({ kind: "changed", left: '  "title": "A"', right: '  "title": "B"' });
    // old (removido) e novo (adicionado) ocupam a mesma posição → pareados como alterados
    expect(rows.some((r) => r.left?.includes('"old"'))).toBe(true);
    expect(rows.some((r) => r.right?.includes('"novo"'))).toBe(true);
  });
  it("criação (before nulo) é só adições; exclusão é só remoções", () => {
    expect(diffJson(null, { a: 1 }).rows.filter((r) => r.kind === "added").length).toBeGreaterThan(0);
    expect(diffJson({ a: 1 }, null).rows.filter((r) => r.kind === "removed").length).toBeGreaterThan(0);
  });
  it("itens de array inseridos não 'deslocam' o resto como mudança", () => {
    const { rows } = diffJson({ ids: [1, 2, 3] }, { ids: [1, 9, 2, 3] });
    expect(rows.filter((r) => r.kind === "added")).toHaveLength(1);
    expect(rows.filter((r) => r.kind === "changed" || r.kind === "removed")).toHaveLength(0);
  });
});

describe("redação de segredos", () => {
  it("oculta tokens/senhas em qualquer profundidade", () => {
    const out = redactSecrets({ name: "x", authentication: { data: { password: "p", username: "u" } }, api_token: "t", list: [{ signing_secret: "s", ok: 1 }] });
    expect(JSON.stringify(out)).not.toMatch(/"p"|"t"|"s"/);
    expect(out.name).toBe("x");
    expect(hasRedactions(out)).toBe(true);
    expect(hasRedactions({ a: 1 })).toBe(false);
  });
});
