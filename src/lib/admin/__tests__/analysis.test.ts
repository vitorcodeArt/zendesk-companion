import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { brokenReferences, conflictingRules, emptyViews, unusedFields, unusedMacros } from "../analysis";
import { diffSnapshots, type SnapshotData } from "../snapshot";

const rule = (id: number, actions: unknown[], active = true, all = [{ field: "status", operator: "is", value: "new" }]) => ({ id, title: `R${id}`, active, conditions: { all, any: [] }, actions });

describe("análises", () => {
  it("duplicadas, conflitantes e sobrepostas", () => {
    const high = [{ field: "priority", value: "high" }];
    expect(conflictingRules("triggers", [rule(1, high), rule(2, high)])[0].type).toBe("duplicate");
    expect(conflictingRules("triggers", [rule(1, high), rule(2, [{ field: "priority", value: "low" }])])[0].type).toBe("conflict");
    expect(conflictingRules("triggers", [rule(1, high), rule(2, [{ field: "current_tags", value: "a" }])])[0].type).toBe("same_conditions");
    expect(conflictingRules("triggers", [rule(1, high), rule(2, high, false)])).toEqual([]);
  });
  it("referências inexistentes ou inativas, ignorando valores especiais", () => {
    const rules = { triggers: [rule(1, [{ field: "group_id", value: "9" }, { field: "assignee_id", value: "current_user" }, { field: "custom_fields_5", value: "x" }])] };
    const found = brokenReferences({ rules, groups: [], fields: [{ id: 5, title: "Antigo", active: false }], agents: [] });
    expect(found.map((f) => f.message).join(" ")).toMatch(/grupo inexistente.*campo inativo/);
    expect(found).toHaveLength(2);
    // sem a lista (incompleta), não acusa nada
    expect(brokenReferences({ rules })).toEqual([]);
  });
  it("macros sem uso, campos sem uso e views vazias", () => {
    expect(unusedMacros([{ id: 1, usage_30d: 0 }, { id: 2, usage_30d: 3 }, { id: 3 }])).toHaveLength(1);
    const sources = { forms: [{ id: 1, name: "F", ticket_field_ids: [10] }], triggers: [], automations: [], macros: [], views: [] };
    expect(unusedFields([{ id: 10, removable: true }, { id: 11, removable: true }, { id: 12, removable: false }], sources).map((f) => f.items[0].id)).toEqual(["11"]);
    expect(emptyViews([{ id: 1 }, { id: 2 }], [{ view_id: 1, value: 0 }, { view_id: 2, value: null }])).toHaveLength(1);
  });
});

describe("comparação de backups", () => {
  const snap = (triggers: Record<string, unknown>[]): SnapshotData => ({ subdomain: "a", takenAt: "", resources: { triggers }, warnings: {} });
  it("adicionados, removidos e alterados, ignorando datas", () => {
    const [d] = diffSnapshots(
      snap([{ id: 1, title: "A", updated_at: "1" }, { id: 2, title: "B" }, { id: 3, title: "C" }]),
      snap([{ id: 1, title: "A", updated_at: "2" }, { id: 2, title: "B2" }, { id: 4, title: "D" }]),
    ).filter((x) => x.resource === "triggers");
    expect([d.added.map((i) => i.id), d.removed.map((i) => i.id), d.changed.map((i) => i.id)]).toEqual([["4"], ["3"], ["2"]]);
  });
});
