import { describe, expect, it } from "vitest";
import { planTest, readAudits } from "./test-plan";
import type { Scenario } from "./simulate";

const scenario: Scenario = {
  update: "Change",
  facts: { subject: "Ajuda", status: "solved", group_id: "7", assignee_id: "99", current_tags: "chat" },
  previous: { status: "open" },
  message: "Obrigado",
  messagePublic: true,
};
const rule = {
  title: "Avisar",
  conditions: {
    all: [{ field: "status", operator: "value", value: "solved" }, { field: "via_id", operator: "is", value: "75" }, { field: "organization_id", operator: "is", value: "1" }],
    any: [{ field: "current_tags", operator: "includes", value: "chat" }, { field: "current_via_id", operator: "is", value: "29" }],
  },
  actions: [{ field: "notification_user", value: ["requester_id", "s", "b"] }, { field: "notification_webhook", value: ["w", "{}"] }],
};
const options = { skipExternal: true, updateBy: "agent" as const };

describe("planTest", () => {
  const plan = planTest(rule, scenario, "zc_teste_abc", options);

  it("restringe a cópia à tag de teste e tira o canal que a API não reproduz", () => {
    expect(plan.trigger).toMatchObject({ title: "[TESTE ZC] Avisar", active: true });
    const conditions = plan.trigger.conditions as { all: { field: string; value: string }[]; any: unknown[] };
    expect(conditions.all.map((c) => c.field)).toEqual(["status", "organization_id", "current_tags"]);
    expect(conditions.all.at(-1)?.value).toBe("zc_teste_abc");
    expect(conditions.any).toHaveLength(2); // a tag "chat" do cenário já satisfaz o grupo
    expect(plan.removedConditions.map((c) => c.field)).toEqual(["via_id"]);
    expect(plan.notReproduced).toEqual(["organization_id"]);
  });

  it("pula o que sai para fora e marca o disparo", () => {
    expect(plan.skippedActions.map((a) => a.field)).toEqual(["notification_webhook"]);
    expect((plan.trigger.actions as { field: string; value: unknown }[]).map((a) => a.field)).toEqual(["notification_user", "current_tags"]);
  });

  it("cria no estado anterior e atualiza só o que muda, sem copiar o que as condições não olham", () => {
    expect(plan.create).toEqual({ subject: "Ajuda", comment: { body: "Ajuda", public: true }, tags: ["zc_teste_abc", "chat"], status: "open" });
    expect(plan.update).toEqual({ status: "solved", comment: { body: "Obrigado", public: true } });
  });

  it("não deixa a cópia sem a tag mesmo sem condições", () => {
    const empty = planTest({ actions: [] }, { ...scenario, update: "Create" }, "zc_teste_x", options);
    expect(empty.trigger.conditions).toEqual({ all: [{ field: "current_tags", operator: "includes", value: "zc_teste_x" }], any: [] });
    expect(empty.update).toBeNull();
  });
});

describe("usuário atual", () => {
  const as = (value: string) => planTest({ conditions: { all: [{ field: "role", operator: "is", value }] } }, scenario, "zc_teste_r", options);

  it("sai da cópia quando exige o cliente, e fica quando a sua conta já cumpre", () => {
    expect(as("end_user").removedConditions.map((c) => c.field)).toEqual(["role"]);
    expect((as("end_user").trigger.conditions as { all: { field: string }[] }).all.map((c) => c.field)).toEqual(["current_tags"]);
    expect(as("agent").removedConditions).toEqual([]);
    expect(as("agent").notReproduced).toEqual([]);
  });
});

describe("readAudits", () => {
  it("reconhece a regra marcada só no topo da auditoria", () => {
    const via = { source: { rel: "trigger", from: { id: 5, title: "Cópia" } } };
    expect(readAudits([{ via, events: [{ type: "Comment", author_id: -1, body: "Oi" }] }], "5", "1")[0]).toMatchObject({ author: "rule", fromCopy: true });
  });

  it("diz quem escreveu cada coisa", () => {
    const via = { source: { rel: "trigger", from: { id: 5, title: "Cópia" } } };
    const events = readAudits(
      [{ events: [{ type: "Comment", author_id: 1, body: "Oi" }, { type: "Comment", author_id: 2, body: "Resposta", via }, { type: "Change", field_name: "tags", value: ["a", "b"], via }, { type: "Change", field_name: "status", value: "open" }] }],
      "5", "1",
    );
    expect(events).toEqual([
      { kind: "message", author: "customer", rule: undefined, fromCopy: false, public: true, body: "Oi" },
      { kind: "message", author: "rule", rule: "Cópia", fromCopy: true, public: true, body: "Resposta" },
      { kind: "change", rule: "Cópia", fromCopy: true, field: "tags", value: "a b" },
    ]);
  });
});
