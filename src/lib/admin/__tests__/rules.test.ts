import { describe, expect, it } from "vitest";
import { changedPayload, toWriteShape } from "../rules/shape";
import { automationDefinitions, normalizeDefinitions, withLookups } from "../rules/definitions";
import { canRender, changeOperator, getActions, getConditions, newRow, replaceAt, setActions, setConditions } from "../rules/model";
import { describeRule, ruleSearchText } from "../rules/describe";
import { actionErrors, validateAutomation } from "../rules/validate";
import { fromDayInterval, intervalErrors, toDayInterval } from "../rules/schedule";
import { getTarget, setTarget } from "../rules/sla";
import { joinTitle, readRestriction, splitTitle, writeRestriction } from "../rules/macro";
import { buildLayout, groupTriggers, moveItem } from "../rules/layout";

const defs = normalizeDefinitions({
  definitions: {
    conditions_all: [
      { subject: "status", title: "Status", operators: [{ value: "is", title: "Is" }, { value: "changed", title: "Changed", terminal: true }], values: [{ value: "new", title: "New", enabled: true }] },
      { subject: "current_tags", title: "Tags", operators: [{ value: "includes", title: "Includes" }] },
      { subject: "update_type", title: "Ticket", operators: [{ value: "is", title: "Is" }] },
    ],
    conditions_any: [{ subject: "status", title: "Status", operators: [{ value: "is", title: "Is" }] }],
    actions: [{ subject: "group_id", title: "Group", values: [{ value: "7", title: "Suporte N2" }] }, { subject: "notification_user", title: "Email user" }],
  },
});

// JSON com coisas que o construtor não conhece: chaves extras, campo desconhecido, valor complexo
const trigger = {
  id: 1, title: "T", active: true, category_id: "10", futuro: { x: 1 },
  conditions: {
    all: [{ field: "status", operator: "is", value: "new", extra: true }, { field: "campo_novo", operator: "within", value: { a: [1] } }],
    any: [{ field: "current_tags", operator: "includes", value: "vip" }],
    outro_grupo: [1],
  },
  actions: [{ field: "group_id", value: "7" }, { field: "notification_user", value: ["current_user", "Oi", "Corpo\ncom linha"] }],
};

describe("construtor: ida e volta JSON ↔ UI sem perder dados", () => {
  const roundTrip = (item: Record<string, unknown>, resource: string) => {
    let out = item;
    const c = getConditions(out, resource);
    out = setConditions(out, resource, "all", c.all);
    out = setConditions(out, resource, "any", c.any);
    return "actions" in item ? setActions(out, getActions(out)) : out;
  };
  it("ler e gravar sem editar é idêntico, inclusive o que ele não sabe desenhar", () => {
    expect(roundTrip(trigger, "triggers")).toEqual(trigger);
    const view = { title: "V", all: [{ field: "x", operator: "y" }], any: [], output: { columns: ["status", 123] } };
    expect(roundTrip(view, "views")).toEqual(view);
    const sla = { filter: { all: [{ field: "type", operator: "is", value: "incident" }], any: [] }, policy_metrics: [] };
    expect(roundTrip(sla, "slas")).toEqual(sla);
  });
  it("editar uma linha não toca nas outras nem nas chaves extras", () => {
    const { all } = getConditions(trigger, "triggers");
    const out = setConditions(trigger, "triggers", "all", replaceAt(all, 0, { ...all[0], value: "open" }));
    expect(out).toEqual({ ...trigger, conditions: { ...trigger.conditions, all: [{ field: "status", operator: "is", value: "open", extra: true }, all[1]] } });
  });
  it("linha desconhecida cai no JSON; conhecida é desenhada", () => {
    expect(canRender(trigger.conditions.all[0], defs.all)).toBe(true);
    expect(canRender(trigger.conditions.all[1], defs.all)).toBe(false);
    expect(canRender({ field: "status", operator: "operador_novo", value: "new" }, defs.all)).toBe(false);
    expect(canRender(trigger.actions[1], defs.actions)).toBe(true);
    expect(canRender(null, defs.all)).toBe(false);
  });
  it("operador sem valor remove o value e o devolve ao voltar", () => {
    const def = defs.all[0];
    const changed = changeOperator({ field: "status", operator: "is", value: "new" }, "changed", def);
    expect(changed).toEqual({ field: "status", operator: "changed" });
    expect(changeOperator(changed, "is", def)).toEqual({ field: "status", operator: "is", value: "new" });
    expect(newRow(defs.actions[1], false)).toEqual({ field: "notification_user", value: ["", "", ""] });
  });
});

describe("formato de gravação", () => {
  const read = {
    id: 3, title: "Meus", raw_title: "{{dc.meus}}", default: false,
    conditions: { all: [{ field: "status", operator: "is", value: "open" }], any: [] },
    execution: { columns: [{ id: "status", title: "Status" }, { id: 555, title: "Campo" }], group: { id: "priority", order: "desc" }, sort: null },
  };
  it("visualização: conditions→all/any e execution→output; é idempotente", () => {
    const w = toWriteShape("views", read);
    expect(w).toEqual({ id: 3, title: "{{dc.meus}}", all: read.conditions.all, any: [], output: { columns: ["status", 555], group_by: "priority", group_order: "desc" } });
    expect(toWriteShape("views", w)).toEqual(w);
    expect(toWriteShape("views", { active: false })).toEqual({ active: false });
  });
  it("gatilhos mantêm `conditions`; recursos que não são regra ficam intactos", () => {
    expect(toWriteShape("triggers", trigger)).toEqual(trigger);
    expect(toWriteShape("brands", { default: true })).toEqual({ default: true });
  });
  it("mudar ações reenvia condições e ações juntas; mudar só o título não", () => {
    expect(changedPayload("triggers", trigger, { ...trigger, title: "Novo" })).toEqual({ title: "Novo" });
    const p = changedPayload("triggers", trigger, { ...trigger, actions: [] });
    expect(Object.keys(p).sort()).toEqual(["actions", "conditions"]);
    const auto = { all: [{ field: "a" }], any: [], actions: [{ field: "b" }] };
    expect(Object.keys(changedPayload("automations", auto, { ...auto, all: [] })).sort()).toEqual(["actions", "all", "any"]);
  });
  it("agenda sempre envia nome e fuso; restrição removida vai como null", () => {
    const s = { name: "A", time_zone: "Brasilia", intervals: [] };
    expect(changedPayload("schedules", s, { ...s, intervals: [{ start_time: 1, end_time: 2 }] })).toMatchObject({ name: "A", time_zone: "Brasilia" });
    expect(changedPayload("schedules", s, s)).toEqual({});
    expect(changedPayload("macros", { title: "m", restriction: { type: "User", id: 1 } }, { title: "m" })).toEqual({ restriction: null });
  });
});

describe("definições e texto em português", () => {
  it("frase da regra usa nomes das definições", () => {
    const item = {
      conditions: { all: [{ field: "status", operator: "is", value: "new" }, { field: "current_tags", operator: "includes", value: "vip" }], any: [] },
      actions: [{ field: "group_id", value: "7" }],
    };
    expect(describeRule(item, "triggers", defs)).toBe("Quando o status é Novo E a tag contém vip → atribuir ao grupo Suporte N2");
  });
  it("valor complexo e eventos aparecem legíveis", () => {
    const text = describeRule({ conditions: { all: [{ field: "update_type", operator: "is", value: "Create" }, { field: "x", operator: "within", value: { dias: 2 } }], any: [] }, actions: [] }, "triggers");
    expect(text).toContain("o ticket é criado");
    expect(text).toContain('{"dias":2}');
  });
  it("busca encontra tag, id de campo e nome do grupo", () => {
    const text = ruleSearchText(trigger, "triggers", defs);
    for (const q of ["vip", "campo_novo", "suporte n2"]) expect(text).toContain(q);
  });
  it("automações: tira o que é só de gatilho e acrescenta tempo apenas em 'todas'", () => {
    const a = automationDefinitions(defs, {});
    expect(a.all.map((f) => f.field)).toContain("SOLVED");
    expect(a.any.map((f) => f.field)).not.toContain("SOLVED");
    expect(a.all.map((f) => f.field)).not.toContain("update_type");
    expect(a.all.find((f) => f.field === "status")?.operators?.map((o) => o.value)).toEqual(["is"]);
  });
  it("lookups só preenchem o que veio sem lista", () => {
    const d = withLookups(defs, { groups: [{ value: 9, title: "Outro" }] });
    expect(d.actions[0].values).toEqual([{ value: "7", title: "Suporte N2" }]);
  });
});

describe("automações", () => {
  const ok = { all: [{ field: "status", operator: "is", value: "solved" }, { field: "SOLVED", operator: "greater_than", value: "96" }], any: [], actions: [{ field: "status", value: "closed" }] };
  it("aceita a automação clássica de fechamento", () => expect(validateAutomation(ok)).toEqual({ errors: [], warnings: [] }));
  it("exige tempo, âncora e ação", () => {
    expect(validateAutomation({ all: [], any: [], actions: [] }).errors).toHaveLength(3);
  });
  it("avisa quando nada anula a condição", () => {
    expect(validateAutomation({ ...ok, actions: [{ field: "priority", value: "high" }] }).warnings).toHaveLength(1);
    const tagged = { ...ok, all: [...ok.all, { field: "current_tags", operator: "not_includes", value: "avisado" }], actions: [{ field: "current_tags", value: "avisado" }] };
    expect(validateAutomation(tagged).warnings).toEqual([]);
  });
});

describe("horários, SLA e macros", () => {
  it("intervalos: segunda 09:00–17:00 são os minutos 1980–2460", () => {
    expect(toDayInterval({ start_time: 1980, end_time: 2460 })).toEqual({ day: 1, start: "09:00", end: "17:00" });
    expect(fromDayInterval({ day: 1, start: "09:00", end: "17:00" })).toEqual({ start_time: 1980, end_time: 2460 });
    expect(fromDayInterval({ day: 6, start: "18:00", end: "00:00" }).end_time).toBe(10080);
    expect(intervalErrors([{ start_time: 10, end_time: 20 }, { start_time: 15, end_time: 30 }])).toHaveLength(1);
  });
  it("meta de SLA preserva chaves extras e converte unidade no SLA de grupo", () => {
    const list = [{ priority: "high", metric: "first_reply_time", target: 60, target_in_seconds: 3600, business_hours: false, x: 1 }];
    expect(getTarget(list, "slas", "high", "first_reply_time")).toEqual({ minutes: 60, businessHours: false });
    expect(setTarget(list, "slas", "high", "first_reply_time", { minutes: 30 })).toEqual([{ priority: "high", metric: "first_reply_time", target: 30, business_hours: false, x: 1 }]);
    expect(setTarget([], "group-slas", "low", "group_ownership_time", { minutes: 30 })[0].target).toBe(1800);
    expect(setTarget(list, "slas", "high", "first_reply_time", { minutes: null })).toEqual([]);
  });
  it("categoria por '::' e restrição", () => {
    expect(splitTitle("Vendas::BR::Saudação")).toEqual({ category: "Vendas::BR", name: "Saudação" });
    expect(joinTitle("", "Oi")).toBe("Oi");
    expect(readRestriction({ restriction: { type: "User", id: 5 } }, "5").mode).toBe("me");
    expect(writeRestriction({}, "groups", { groupIds: [1, 2] })).toEqual({ restriction: { type: "Group", id: 1, ids: [1, 2] } });
  });
});

describe("organização de gatilhos", () => {
  const cats = [{ id: "2", name: "B", position: 1 }, { id: "1", name: "A", position: 0 }];
  const trg = [{ id: 10, category_id: "1", position: 2 }, { id: 11, category_id: "1", position: 1 }, { id: 12, category_id: "2", position: 1 }];
  const cols = groupTriggers(cats, trg);
  it("agrupa por categoria na ordem de execução", () => {
    expect(cols.map((c) => [c.name, c.triggers.map((t) => t.id)])).toEqual([["A", [11, 10]], ["B", [12]]]);
  });
  it("sem mudança não envia nada", () => expect(buildLayout(cols, cols)).toEqual({ categories: [], triggers: [] }));
  it("mover entre categorias envia só o que mudou de lugar", () => {
    expect(buildLayout(cols, moveItem(cols, "10", "2", 0))).toEqual({
      categories: [],
      triggers: [{ id: "10", position: 1, category_id: "2" }, { id: "12", position: 2, category_id: "2" }],
    });
  });
  it("trocar a ordem das categorias envia as posições delas", () => {
    expect(buildLayout(cols, [cols[1], cols[0]]).categories).toEqual([{ id: "2", position: 0 }, { id: "1", position: 1 }]);
  });
});

describe("ações de macro em gatilhos", () => {
  const item = { actions: [{ field: "comment_value_html", value: "<p>Oi</p>" }, { field: "comment_mode_is_public", value: "true" }] };
  it("são recusadas em gatilhos e automações, não em macros", () => {
    expect(actionErrors("triggers", item)[0]).toContain("comment_value_html, comment_mode_is_public");
    expect(actionErrors("automations", item)).toHaveLength(1);
    expect(actionErrors("macros", item)).toEqual([]);
  });
});
