import { describe, expect, it } from "vitest";
import { buildReport, diagnose, type SentTest } from "./test-report";
import type { Scenario } from "./simulate";

const scenario: Scenario = { update: "Create", facts: {}, previous: {}, message: "Oi", messagePublic: true };
const sent: SentTest = {
  trigger: {
    conditions: { all: [{ field: "role", operator: "is", value: "end_user" }, { field: "current_tags", operator: "includes", value: "zc_teste_x" }], any: [] },
    actions: [{ field: "notification_webhook", value: ["w1", '{"token":"segredo"}'] }],
  },
  create: { subject: "Oi" }, update: null, removedConditions: [], skippedActions: [],
};
const ticket = { id: 1, tags: ["zc_teste_x"], via: { channel: "api" } };

describe("diagnose", () => {
  it("aponta a condição de usuário atual, que o teste grava como agente", () => {
    const d = diagnose(sent, ticket, scenario);
    expect(d.all.map((c) => c.outcome)).toEqual(["fail", "pass"]);
    expect(d.verdict).toBe("no");
  });
});

describe("buildReport", () => {
  it("resume o teste sem o corpo de webhooks", () => {
    const text = buildReport({ title: "G", subdomain: "acme", fired: false, error: null, scenario, sent, ticket, events: [], steps: [{ label: "Limpeza", status: "done" }] });
    expect(text).toContain("NÃO disparou");
    expect(text).toContain("[FALHA] (todas)");
    expect(text).toContain("(nenhum)");
    expect(text).not.toContain("segredo");
  });
});
