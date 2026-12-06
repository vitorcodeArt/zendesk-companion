import { describe, expect, it } from "vitest";
import { GROUP_LABELS, RESOURCES, getResource } from "../resources";

const EXPECTED: Record<string, string[]> = {
  rules: ["Gatilhos", "Automações", "Macros", "Visualizações", "SLAs", "SLAs por grupo", "Horários"],
  tickets: ["Campos de ticket", "Formulários", "Status personalizados", "Tags"],
  people: ["Usuários", "Grupos", "Organizações", "Campos de usuário", "Campos de organização", "Funções"],
  account: ["Marcas", "Endereços de suporte", "Conteúdo dinâmico", "Webhooks", "Auditoria"],
};

describe("registro de recursos", () => {
  it("tem todas as abas pedidas, agrupadas", () => {
    for (const [group, labels] of Object.entries(EXPECTED)) {
      expect(RESOURCES.filter((r) => r.group === group && !r.hidden).map((r) => r.label)).toEqual(labels);
      expect(GROUP_LABELS).toHaveProperty(group);
    }
  });
  it("chaves únicas e sem espaços (viram segmento de URL)", () => {
    const keys = RESOURCES.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k) => /^[a-z-]+$/.test(k))).toBe(true);
    expect(keys).not.toContain("history"); // reservado para a tela de Histórico
  });
  it("recursos prontos são consistentes", () => {
    for (const r of RESOURCES.filter((x) => x.status === "ready")) {
      expect(r.endpoints.list, r.key).toMatch(/^\/api\/v2\//);
      expect(r.collection, r.key).toBeTruthy();
      expect(r.columns.length, r.key).toBeGreaterThan(0);
      expect(r.searchKeys.length, r.key).toBeGreaterThan(0);
      for (const f of r.filters) expect(f.options.length).toBeGreaterThan(0);
      if (r.endpoints.show) expect(r.endpoints.show).toContain("{id}");
      if (r.endpoints.update) expect(r.endpoints.update).toContain("{id}");
      if (r.endpoints.delete) expect(r.endpoints.delete).toContain("{id}");
      const reorder = r.endpoints.reorder;
      if (reorder?.positions) expect(reorder.path, r.key).toMatch(/update_many$/);
      else if (reorder) expect(reorder.bodyKey, r.key).toMatch(/_ids$/);
      if (r.endpoints.bulkUpdate) expect(r.active, r.key).toBeDefined(); // ativar/desativar em lote precisa saber o campo
    }
  });
  it("somente leitura não expõe nenhum endpoint de escrita", () => {
    for (const r of RESOURCES.filter((x) => x.readOnly)) {
      const e = r.endpoints;
      expect([e.create, e.update, e.delete, e.reorder, e.bulkUpdate, e.bulkDelete].filter(Boolean), r.key).toEqual([]);
    }
  });
  it("abas não implementadas ficam como 'soon' e inertes", () => {
    const soon = RESOURCES.filter((r) => r.status === "soon").map((r) => r.key).sort();
    expect(soon).toEqual(["dynamic-content", "users"]);
    expect(RESOURCES.filter((r) => r.status === "soon").every((r) => r.readOnly && r.endpoints.list === "")).toBe(true);
  });
  it("recursos com reorder da especificação", () => {
    for (const k of ["triggers", "automations", "macros", "views", "slas", "group-slas", "ticket-forms", "user-fields", "organization-fields"]) {
      expect(getResource(k)?.endpoints.reorder, k).toBeDefined();
    }
  });
  it("webhooks ativam por status, não por active", () => {
    expect(getResource("webhooks")?.active).toEqual({ key: "status", on: "active", off: "inactive" });
  });
});
