import { describe, expect, it } from "vitest";
import { queuesText, readQueues } from "./queues";

const groups = (...names: string[]) => ({ count: names.length, groups: names.map((name, i) => ({ id: i + 1, name })) });

describe("readQueues", () => {
  const queues = readQueues([
    { id: "b", name: "Geral", order: 2, priority: 1, definition: { all: [], any: [{ field: "priority", operator: "is", value: "normal" }] }, primary_groups: groups("Suporte"), secondary_groups: groups("Reserva") },
    { id: "a", name: "Urgentes", order: 1, priority: 10, definition: { all: [{ field: "priority", operator: "is", value: "urgent" }] }, subqueues: { count: 1, subqueues: [{ name: "BPO", percentage: 100, primary_groups: groups("Parceiro") }] } },
  ]);

  it("ordena pela ordem de avaliação e descreve condições e grupos", () => {
    expect(queues.map((q) => q.name)).toEqual(["Urgentes", "Geral"]);
    expect(queues[0].all).toHaveLength(1);
    expect(queues[1]).toMatchObject({ primary: ["Suporte"], secondary: ["Reserva"] });
    expect(queues[0].subqueues[0]).toMatchObject({ percentage: 100, primary: ["Parceiro"] });
  });

  it("vira texto para o Claude", () => {
    const text = queuesText(queues);
    expect(text).toContain("1. **Urgentes**");
    expect(text).toContain("Subfila BPO (100%): grupos principais: Parceiro");
    expect(text).toContain("grupos principais: Suporte; secundários: Reserva");
  });
});
