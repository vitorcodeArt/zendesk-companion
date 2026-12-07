import { describe, expect, it } from "vitest";
import { canAskClaude, parsePastedProposals, parseTicketRef } from "../ask";

const one = { resource: "triggers", action: "update", id: 101, payload: { title: "X" }, reason: "pedido do cliente" };

describe("pedir ao Claude", () => {
  it("usuários e recursos somente leitura ficam de fora", () => {
    expect(canAskClaude("triggers")).toBe(true);
    for (const r of ["users", "audit", "tags", "nada"]) expect(canAskClaude(r)).toBe(false);
  });
  it("reconhece o número do ticket", () => {
    expect([parseTicketRef("48213"), parseTicketRef(" #48213 "), parseTicketRef("https://a.zendesk.com/agent/tickets/48213?x=1")]).toEqual(["48213", "48213", "48213"]);
    expect(parseTicketRef("ticket do João")).toBeNull();
  });
  it("lê o bloco JSON no meio da resposta, com um item ou uma lista", () => {
    const text = `Sugiro isto:\n\n\`\`\`json\n${JSON.stringify(one)}\n\`\`\`\nAbraço`;
    expect(parsePastedProposals(text).proposals).toMatchObject([{ id: "101", action: "update" }]);
    expect(parsePastedProposals(JSON.stringify([one, { ...one, action: "delete", payload: null }])).proposals).toHaveLength(2);
  });
  it("explica quando não dá para usar", () => {
    expect(parsePastedProposals("sem json aqui").error).toContain("Não encontrei");
    expect(parsePastedProposals('```json\n{"resource":"triggers","action":"apagar"}\n```').error).toContain("formato");
  });
});
