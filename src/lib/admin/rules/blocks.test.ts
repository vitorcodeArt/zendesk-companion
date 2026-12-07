import { describe, expect, it } from "vitest";
import { actionMessage, diffRows, hiddenKeys } from "./blocks";

const a = { field: "status", operator: "is", value: "new" };
const b = { field: "priority", operator: "is", value: "high" };
const c = { field: "current_tags", operator: "includes", value: "vip" };

describe("diffRows", () => {
  it("não marca nada na criação nem na exclusão", () => {
    expect(diffRows(null, [a, b]).map((x) => x.status)).toEqual(["same", "same"]);
    expect(diffRows([a], null).map((x) => x.status)).toEqual(["same"]);
  });

  it("marca o que entra e o que sai, ignorando a ordem das chaves", () => {
    const reordered = { value: "new", operator: "is", field: "status" };
    expect(diffRows([a, b], [reordered, c])).toEqual([
      { row: reordered, status: "same" },
      { row: c, status: "added" },
      { row: b, status: "removed" },
    ]);
  });

  it("conta linhas repetidas", () => {
    expect(diffRows([a, a], [a]).map((x) => x.status)).toEqual(["same", "removed"]);
  });
});

describe("actionMessage", () => {
  it("devolve a mensagem inteira, sem as tags HTML", () => {
    expect(actionMessage({ field: "comment_value_html", value: "<p>Olá &amp; bem-vindo</p><p>Tchau<br>!</p>" })).toBe("Olá & bem-vindo\nTchau\n!");
    expect(actionMessage({ field: "notification_user", value: ["requester_id", "Assunto", "Corpo"] })).toBe("Corpo");
    expect(actionMessage({ field: "notification_webhook", value: ["w1", '{"a":"<b>"}'] })).toBe('{"a":"<b>"}');
  });

  it("não inventa mensagem para as outras ações", () => {
    expect(actionMessage({ field: "status", value: "solved" })).toBeNull();
  });
});

describe("hiddenKeys", () => {
  it("lista só o que os blocos não mostram", () => {
    expect(hiddenKeys(null, { title: "x", actions: [], output: { columns: [] }, restriction: null })).toEqual(["output"]);
    expect(hiddenKeys({ id: 1, updated_at: "a", policy_metrics: [1] }, { id: 1, updated_at: "b", policy_metrics: [2] })).toEqual(["policy_metrics"]);
  });
});
