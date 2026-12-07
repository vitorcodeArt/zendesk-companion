import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "../csv";
import { findFieldUsage, importOptions, optionErrors, optionsToCsv, slugTag } from "../fields";
import { parseUserCsv } from "../user-import";
import { changedPayload, toWriteShape } from "../rules/shape";

describe("CSV", () => {
  it("lida com aspas, ponto e vírgula e quebras de linha", () => {
    expect(parseCsv('a;b\r\n"x;1";"diz ""oi""\nfim"\n\n')).toEqual([["a", "b"], ["x;1", 'diz "oi"\nfim']]);
  });
  it("neutraliza fórmulas na exportação e desfaz na importação", () => {
    const csv = optionsToCsv([{ name: "=SOMA(A1)", value: "soma" }]);
    expect(csv).toContain("'=SOMA(A1)");
    expect(importOptions([], csv).options).toEqual([{ name: "=SOMA(A1)", value: "soma" }]);
    expect(toCsv([["a,b"]])).toBe('"a,b"\n');
  });
});

describe("opções de lista", () => {
  const current = [{ id: 1, name: "Maçã", value: "maca" }, { id: 2, name: "Pera", value: "pera" }];
  it("importar renomeia pela tag, mantém o id, acrescenta novas e não remove", () => {
    expect(importOptions(current, "nome,tag\nMaçã verde,maca\nUva Itália,\n")).toEqual({
      options: [{ id: 1, name: "Maçã verde", value: "maca" }, current[1], { name: "Uva Itália", value: "uva_italia" }],
      added: 1, renamed: 1,
    });
  });
  it("valida vazio, espaço e tag repetida", () => {
    expect(slugTag("Ação Rápida!")).toBe("acao_rapida");
    expect(optionErrors([{ name: "a", value: "x y" }, { name: "", value: "z" }, { name: "b", value: "z" }])).toHaveLength(3);
    expect(optionErrors(current)).toEqual([]);
  });
});

describe("uso de um campo", () => {
  const sources = {
    forms: [{ name: "Padrão", ticket_field_ids: [55] }, { name: "Outro", ticket_field_ids: [551] }],
    triggers: [{ title: "T1", conditions: { all: [{ field: "custom_fields_55", operator: "is", value: "x" }] } }, { title: "T2", conditions: { all: [{ field: "custom_fields_551" }] } }],
    automations: [{ title: "A1", actions: [{ field: "custom_fields_55", value: "y" }] }],
    macros: [{ title: "M1", actions: [{ field: "comment_value", value: "Valor: {{ticket.ticket_fields_55}}" }] }],
    views: [{ title: "V1", execution: { columns: [{ id: 55 }] } }, { title: "V2", execution: { columns: [{ id: "status" }] } }],
  };
  it("acha em formulários, gatilhos, automações, macros e visualizações, sem confundir ids parecidos", () => {
    expect(findFieldUsage("ticket-fields", { id: 55 }, sources)).toEqual([
      { kind: "Formulários", names: ["Padrão"] }, { kind: "Gatilhos", names: ["T1"] }, { kind: "Automações", names: ["A1"] },
      { kind: "Macros", names: ["M1"] }, { kind: "Visualizações", names: ["V1"] },
    ]);
  });
  it("campos de usuário são achados pela chave", () => {
    const usage = findFieldUsage("user-fields", { id: 1, key: "plano" }, { triggers: [{ title: "VIP", conditions: { all: [{ field: "requester.custom_fields.plano" }] } }] });
    expect(usage).toEqual([{ kind: "Gatilhos", names: ["VIP"] }]);
  });
});

describe("importação de usuários", () => {
  it("valida linha a linha", () => {
    const { rows, error } = parseUserCsv("nome,email,papel\nAna,ana@x.com,agent\n,ruim,chefe\nAna 2,ANA@x.com,\n");
    expect(error).toBeNull();
    expect(rows[0]).toMatchObject({ line: 2, errors: [], user: { email: "ana@x.com", role: "agent" } });
    expect(rows[1].errors).toHaveLength(3);
    expect(rows[2].errors).toEqual(["e-mail repetido no arquivo"]);
  });
  it("recusa coluna de senha", () => {
    expect(parseUserCsv("nome,email,password\na,a@x.com,123").error).toMatch(/senha/);
  });
});

describe("formato de gravação de campos e formulários", () => {
  it("usa os placeholders raw_ e preserva o id das opções", () => {
    expect(toWriteShape("ticket-fields", {
      title: "Fruta", raw_title: "{{dc.fruta}}", system_field_options: [],
      custom_field_options: [{ id: 1, name: "Maçã", raw_name: "{{dc.maca}}", value: "maca" }],
    })).toEqual({ title: "{{dc.fruta}}", custom_field_options: [{ id: 1, name: "{{dc.maca}}", value: "maca" }] });
  });
  it("marcas do formulário vão juntas", () => {
    const form = { name: "F", in_all_brands: true, restricted_brand_ids: [] };
    expect(changedPayload("ticket-forms", form, { ...form, in_all_brands: false, restricted_brand_ids: [1] })).toEqual({ in_all_brands: false, restricted_brand_ids: [1] });
    expect(Object.keys(changedPayload("ticket-forms", form, { ...form, in_all_brands: false })).sort()).toEqual(["in_all_brands", "restricted_brand_ids"]);
  });
});
