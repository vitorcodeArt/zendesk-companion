import { describe, expect, it } from "vitest";
import { checkCondition, factsFromTicket, fillPlaceholders, simulateActions, simulateRule, type Scenario } from "./simulate";

const base: Scenario = { update: "Change", facts: { status: "solved", priority: "high", current_tags: "vip chat" }, previous: { status: "open" }, message: "Quero um reembolso, por favor", messagePublic: true };
const check = (field: string, operator: string, value?: unknown, s = base) => checkCondition({ field, operator, value }, s);

describe("checkCondition", () => {
  it("compara valores, tags e ordem de status/prioridade", () => {
    expect(check("status", "is", "solved")).toBe("pass");
    expect(check("status", "is_not", "solved")).toBe("fail");
    expect(check("current_tags", "includes", "outra vip")).toBe("pass");
    expect(check("current_tags", "not_includes", "vip")).toBe("fail");
    expect(check("priority", "greater_than", "normal")).toBe("pass");
    expect(check("status", "less_than", "solved")).toBe("fail");
  });

  it("trata mudança usando o valor anterior", () => {
    expect(check("status", "value", "solved")).toBe("pass");
    expect(check("status", "value_previous", "open")).toBe("pass");
    expect(check("status", "not_changed")).toBe("fail");
    expect(check("priority", "changed")).toBe("unknown");
    expect(check("status", "value", "solved", { ...base, update: "Create" })).toBe("fail");
  });

  it("lê texto e comentário do cenário", () => {
    expect(check("comment_includes_word", "includes", "reembolso troca")).toBe("pass");
    expect(check("comment_includes_word", "includes", "reemb")).toBe("fail");
    expect(check("comment_includes_word", "is", "um reembolso")).toBe("pass");
    expect(check("comment_is_public", "is", "true")).toBe("pass");
    expect(check("comment_is_public", "is", "false")).toBe("fail");
    expect(check("update_type", "is", "Create")).toBe("fail");
  });

  it("não adivinha o que não foi informado", () => {
    expect(check("group_id", "is", "7")).toBe("unknown");
    expect(check("assignee_id", "is", "current_user", { ...base, facts: { assignee_id: "1" } })).toBe("unknown");
  });
});

describe("simulateRule", () => {
  const rule = (all: unknown[], any: unknown[] = []) => ({ conditions: { all, any } });
  const ok = { field: "status", operator: "is", value: "solved" };
  const no = { field: "status", operator: "is", value: "new" };
  const idk = { field: "group_id", operator: "is", value: "7" };

  it("decide o veredito pelos dois grupos", () => {
    expect(simulateRule(rule([ok], [no, ok]), "triggers", base).verdict).toBe("fires");
    expect(simulateRule(rule([ok], [no]), "triggers", base).verdict).toBe("no");
    expect(simulateRule(rule([ok, idk]), "triggers", base).verdict).toBe("unknown");
    expect(simulateRule(rule([no, idk]), "triggers", base).verdict).toBe("no");
  });
});

describe("ações", () => {
  const s: Scenario = { ...base, facts: { requester_name: "Ana Souza", ticket_id: "42" } };

  it("separa o que é enviado do que só muda o ticket, ignorando comentários (ações de macro)", () => {
    const item = { actions: [{ field: "comment_value", value: "Oi" }, { field: "notification_user", value: ["requester_id", "#{{ ticket.id }}", "Oi {{ticket.requester.first_name}} {{ticket.url}}"] }, { field: "status", value: "pending" }] };
    expect(simulateActions(item, s)).toEqual({
      replies: [{ kind: "email", to: "requester_id", subject: "#42", body: "Oi Ana {{ticket.url}}" }],
      changes: [{ field: "status", value: "pending" }],
    });
  });

  it("mostra a resposta automática como mensagem pública ao cliente", () => {
    const { replies, changes } = simulateActions({ actions: [{ field: "reply_public", value: "<p>Oi! {{ticket.requester.name}}<br>Recebemos.&nbsp;</p>" }] }, s);
    expect(replies).toEqual([{ kind: "public", body: "Oi! Ana Souza\nRecebemos." }]);
    expect(changes).toEqual([]);
  });

  it("mantém o marcador quando não há valor", () => {
    expect(fillPlaceholders("{{ticket.title}}", s)).toBe("{{ticket.title}}");
  });
});

describe("factsFromTicket", () => {
  it("converte canal, tags e campos personalizados", () => {
    const out = factsFromTicket({ ticket: { id: 1, tags: ["a", "b"], via: { channel: "native_messaging" }, group_id: null, custom_fields: [{ id: 9, value: true }] } });
    expect(out.facts).toMatchObject({ via_id: "75", current_tags: "a b", group_id: "", custom_fields_9: "true" });
  });
});
