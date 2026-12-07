import { describe, expect, it } from "vitest";
import { autoScenario, updateAuthor } from "./auto-scenario";
import { simulateRule } from "./simulate";

const run = (all: unknown[], any: unknown[] = []) => {
  const item = { conditions: { all, any } };
  const scenario = autoScenario(item, "triggers");
  return { scenario, verdict: simulateRule(item, "triggers", scenario).verdict };
};
const c = (field: string, operator: string, value?: unknown) => ({ field, operator, value });

describe("autoScenario", () => {
  it("monta um ticket novo que cumpre as condições", () => {
    const { scenario, verdict } = run(
      [c("update_type", "is", "Create"), c("current_via_id", "includes", ["29", "75"]), c("priority", "greater_than", "normal"), c("comment_includes_word", "includes", "reembolso troca")],
      [c("current_tags", "includes", "vip ouro"), c("group_id", "is", "7")],
    );
    expect(verdict).toBe("fires");
    expect(scenario).toMatchObject({ update: "Create", message: "reembolso", facts: { priority: "high", current_tags: "vip", current_via_id: "29" } });
  });

  it("monta o antes e depois quando a regra olha mudanças", () => {
    const { scenario, verdict } = run([c("status", "value", "solved"), c("priority", "is_not", "low")]);
    expect(verdict).toBe("fires");
    expect(scenario).toMatchObject({ update: "Change", previous: { status: "new" }, facts: { status: "solved" } });
  });
});

describe("updateAuthor", () => {
  it("segue a condição de usuário atual", () => {
    expect(updateAuthor({ conditions: { all: [c("role", "is", "end_user")] } })).toBe("customer");
    expect(updateAuthor({ conditions: { all: [c("role", "is_not", "end_user")] } })).toBe("agent");
    expect(updateAuthor({})).toBe("agent");
  });
});
