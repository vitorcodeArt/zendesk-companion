import { describe, expect, it } from "vitest";
import { automationDefinitions } from "../rules/definitions";
import { canRender } from "../rules/model";

const row = { field: "ticket_is_public", operator: "is", value: "public" };

describe("privacidade do ticket em automações", () => {
  it("é desenhada pelo construtor, venha ou não nas definições de gatilhos", () => {
    for (const trigger of [[], [{ field: "ticket_is_public", title: "Ticket is" }]]) {
      const defs = automationDefinitions({ all: trigger, any: trigger, actions: [] }, {});
      expect(canRender(row, defs.all)).toBe(true);
      expect(canRender(row, defs.any)).toBe(true);
      expect(defs.all.filter((f) => f.field === "ticket_is_public")).toHaveLength(1);
    }
  });
});
