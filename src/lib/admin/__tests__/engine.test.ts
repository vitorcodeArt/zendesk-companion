import { beforeEach, describe, expect, it, vi } from "vitest";

const z = vi.hoisted(() => ({ json: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/zendesk/client", () => ({ zendeskJson: z.json, zendeskFetch: z.fetch }));

import { applyTriggerLayout, createItem, listAll, reorderItems, updateItem } from "../api";
import { zendeskErrorText } from "../errors";
import { queueErrors } from "../rules/validate";
import { getResource } from "../resources";
import { planUndo } from "../undo";
import { ZendeskApiError } from "@/lib/zendesk/errors";

const conn = { id: "c1" } as never;
const def = (k: string) => getResource(k)!;
const sent = (mock: typeof z.json, i = 0) => ({ path: mock.mock.calls[i][1], method: mock.mock.calls[i][2]?.method, body: JSON.parse(mock.mock.calls[i][2]?.body ?? "null") });

beforeEach(() => {
  z.json.mockReset().mockResolvedValue({});
  z.fetch.mockReset().mockResolvedValue(new Response("{}"));
});

describe("payloads conforme a referência da Zendesk", () => {
  it("visualizações gravam all/any e output no topo, mesmo a partir do formato de leitura", async () => {
    await updateItem(conn, def("views"), "3", { conditions: { all: [1], any: [] }, execution: { columns: [{ id: "status" }] } });
    expect(sent(z.json).body).toEqual({ view: { all: [1], any: [], output: { columns: ["status"] } } });
  });
  it("macros/visualizações/automações reordenam por update_many com position, em lotes de 100", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => String(i + 1));
    await reorderItems(conn, def("macros"), ids);
    expect(z.fetch).toHaveBeenCalledTimes(2);
    expect(sent(z.fetch).path).toBe("/api/v2/macros/update_many");
    expect(sent(z.fetch).body.macros[0]).toEqual({ id: 1, position: 1 });
    expect(sent(z.fetch, 1).body.macros[0]).toEqual({ id: 101, position: 101 });
  });
  it("SLA de grupo mantém ids em texto", async () => {
    await reorderItems(conn, def("group-slas"), ["01ABC", "01DEF"]);
    expect(sent(z.fetch).body).toEqual({ group_sla_policy_ids: ["01ABC", "01DEF"] });
  });
  it("categorias usam PATCH e o lote /jobs", async () => {
    await updateItem(conn, def("trigger-categories"), "10", { name: "N" });
    expect(sent(z.json).method).toBe("PATCH");
    await applyTriggerLayout(conn, { categories: [{ id: "10", position: 0 }], triggers: [{ id: "1", position: 1, category_id: "10" }] });
    expect(sent(z.fetch)).toMatchObject({ path: "/api/v2/trigger_categories/jobs", method: "POST", body: { job: { action: "patch" } } });
  });
  it("agenda: grava nome/fuso, depois intervalos e feriados por diferença", async () => {
    z.json.mockImplementation(async (_c, path: string) =>
      path.endsWith("/holidays") ? { holidays: [{ id: 1, name: "Natal", start_date: "2026-12-25", end_date: "2026-12-25" }, { id: 2, name: "Velho", start_date: "x", end_date: "x" }] } : { schedule: { id: 5, name: "A" } });
    await updateItem(conn, def("schedules"), "5", {
      name: "A", time_zone: "Brasilia", intervals: [{ start_time: 1, end_time: 2 }],
      holidays: [{ id: 1, name: "Natal!", start_date: "2026-12-25", end_date: "2026-12-25" }, { name: "Novo", start_date: "2027-01-01", end_date: "2027-01-01" }],
    });
    expect(sent(z.json).body).toEqual({ schedule: { name: "A", time_zone: "Brasilia" } });
    const calls = z.fetch.mock.calls.map((c) => `${c[2].method} ${c[1].split("schedules/5")[1]}`);
    expect(calls).toEqual(["PUT /workweek", "DELETE /holidays/2", "PUT /holidays/1", "POST /holidays"]);
  });
  it("criar agenda também aplica intervalos", async () => {
    z.json.mockImplementation(async (_c, path: string) => (path.endsWith("/holidays") ? { holidays: [] } : { schedule: { id: 9 } }));
    await createItem(conn, def("schedules"), { name: "B", time_zone: "Brasilia", intervals: [] });
    expect(sent(z.fetch).path).toContain("/9/workweek");
  });
  it("macros sem plano para sideload de uso caem na listagem simples", async () => {
    z.json.mockRejectedValueOnce(new ZendeskApiError(403, "x")).mockResolvedValueOnce({ macros: [{ id: 1 }] });
    expect((await listAll(conn, def("macros"))).items).toEqual([{ id: 1 }]);
    expect(z.json.mock.calls[1][1]).not.toContain("include");
  });
  it("erro 422 vira frase legível", () => {
    expect(zendeskErrorText(JSON.stringify({ error: "RecordInvalid", description: "Record validation errors", details: { base: [{ description: "Automation must include a time based condition" }] } })))
      .toBe("Automation must include a time based condition");
    expect(zendeskErrorText(JSON.stringify({ errors: [{ code: "TriggerCategoryNotEmpty", title: "A category with active ticket triggers cannot be deleted." }] }))).toContain("cannot be deleted");
  });
  it("desfazer reorganização de gatilhos restaura o layout anterior", () => {
    const layout = { categories: [{ id: "10", position: 0 }], triggers: [] };
    expect(planUndo({ resource: "triggers", resourceId: null, action: "REORDER", before: layout, after: null, status: "SUCCESS" })).toEqual({ ok: true, kind: "layout", layout });
  });
});

describe("filas do encaminhamento omnichannel", () => {
  const read = {
    id: "01AB", url: "u", order: 2, name: "Atraso", priority: 5, definition: { all: [{ field: "priority", operator: "is", value: "urgent" }], any: [] },
    primary_groups: { count: 1, groups: [{ id: 7, name: "Suporte" }] }, secondary_groups: { count: 0, groups: [] },
  };

  it("grava os grupos como ids, a partir do formato de leitura", async () => {
    await createItem(conn, def("queues"), read);
    expect(sent(z.json)).toMatchObject({ path: "/api/v2/queues", method: "POST" });
    expect(sent(z.json).body.queue).toMatchObject({ name: "Atraso", primary_groups_id: [7], secondary_groups_id: [] });
    expect(Object.keys(sent(z.json).body.queue)).not.toContain("primary_groups");
    expect(Object.keys(sent(z.json).body.queue)).not.toContain("order");
  });

  it("desfazer uma edição reenvia a fila inteira", () => {
    const plan = planUndo({ resource: "queues", action: "UPDATE", status: "SUCCESS", resourceId: "01AB", before: read, after: { ...read, name: "Outro" } } as never);
    expect(plan).toMatchObject({ ok: true, payload: { name: "Atraso", priority: 5, primary_groups_id: [7], definition: read.definition } });
  });

  it("não perde as subfilas", async () => {
    const { primary_groups, secondary_groups, priority, ...parent } = read;
    void primary_groups; void secondary_groups; void priority;
    await updateItem(conn, def("queues"), "01AB", { ...parent, subqueues: { count: 1, subqueues: [{ id: "s1", name: "A", percentage: 100, priority: 1, primary_groups: { groups: [{ id: 7 }] } }] } });
    expect(sent(z.json).body.queue.subqueues).toEqual([{ id: "s1", name: "A", percentage: 100, priority: 1, primary_groups_id: [7] }]);
  });

  it("reordena por PATCH com todos os ids", async () => {
    await reorderItems(conn, def("queues"), ["01CD", "01AB"]);
    expect(sent(z.fetch)).toEqual({ path: "/api/v2/queues/order", method: "PATCH", body: { queue_ids: ["01CD", "01AB"] } });
  });

  it("recusa fila sem nome, condição ou grupo", () => {
    expect(queueErrors({ definition: { all: [], any: [] }, primary_groups_id: [] })).toHaveLength(3);
    expect(queueErrors({ name: "A", definition: read.definition, primary_groups_id: [7] })).toEqual([]);
  });
});
