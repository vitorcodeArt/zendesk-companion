import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ zendeskJson: vi.fn(), zendeskFetch: vi.fn() }));
vi.mock("@/lib/zendesk/client", () => m);
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { createItem, listAll, updateItem } from "../api";
import { findPlaceholderUsage, placeholderOf, variantErrors } from "../dynamic-content";
import { maskUrl, maskWebhook, unmaskPayload } from "../mask";
import { getResource } from "../resources";

const conn = {} as never;
const webhook = {
  id: "w1", name: "ERP", endpoint: "https://u:p@erp.example.com/h?api_key=abc&x=1", signing_secret: { secret: "s3cr3t" },
  authentication: { type: "api_key", add_position: "header", data: { name: "X-Key", value: "super-secreto" } },
  custom_headers: { "X-Auth": "outro-segredo" },
};
const reply = (body: unknown, status = 200) => ({ status, json: async () => body });

beforeEach(() => Object.values(m).forEach((f) => f.mockReset()));

describe("segredos de webhooks", () => {
  it("nada sensível sai do mascaramento", () => {
    const text = JSON.stringify(maskWebhook(webhook));
    for (const secret of ["s3cr3t", "super-secreto", "outro-segredo", "abc", "u:p@"]) expect(text).not.toContain(secret);
    expect(text).toContain("x=1");
    expect(maskUrl("https://example.com/hook")).toBe("https://example.com/hook");
  });
  it("a listagem já vem mascarada", async () => {
    m.zendeskJson.mockResolvedValue({ webhooks: [webhook], meta: { has_more: false } });
    expect(JSON.stringify(await listAll(conn, getResource("webhooks")!))).not.toContain("super-secreto");
  });
  it("o que volta mascarado não é gravado por cima do valor real", () => {
    expect(unmaskPayload({ ...maskWebhook(webhook), name: "Novo" })).toEqual({ id: "w1", name: "Novo" });
  });
  it("atualização com resposta 204 relê o item (mascarado)", async () => {
    m.zendeskFetch.mockResolvedValue(reply(null, 204));
    m.zendeskJson.mockResolvedValue({ webhook });
    const item = await updateItem(conn, getResource("webhooks")!, "w1", { status: "inactive" });
    expect(m.zendeskFetch.mock.calls[0][2]).toMatchObject({ method: "PATCH", body: JSON.stringify({ webhook: { status: "inactive" } }) });
    expect(JSON.stringify(item)).not.toContain("super-secreto");
  });
});

describe("conteúdo dinâmico", () => {
  const def = getResource("dynamic-content")!;
  const pt = { id: 1, locale_id: 19, content: "Olá", default: true, active: true };
  const en = { id: 2, locale_id: 1, content: "Hi", default: false, active: true };

  it("criação manda as variantes no corpo", async () => {
    m.zendeskJson.mockImplementation(async (_c, path: string, init?: RequestInit) => {
      if (init?.method === "POST") return { item: { id: 5 } };
      return path.includes("/variants") ? { variants: [pt], next_page: null } : { item: { id: 5, name: "x" } };
    });
    await createItem(conn, def, { name: "x", default_locale_id: 19, variants: [{ locale_id: 19, content: "Olá", default: true, active: true }] });
    expect(JSON.parse(m.zendeskJson.mock.calls[0][2].body).item).toMatchObject({ default_locale_id: 19, variants: [{ locale_id: 19 }] });
    expect(m.zendeskJson.mock.calls.filter((c) => c[2]?.method)).toHaveLength(1);
  });
  it("trocar a padrão grava a nova primeiro e não desmarca a antiga explicitamente", async () => {
    m.zendeskJson.mockImplementation(async (_c, path: string) => (path.includes("/variants?") ? { variants: [pt, en], next_page: null } : { item: { id: 5 }, variant: {} }));
    await updateItem(conn, def, "5", { variants: [{ ...pt, default: false }, { ...en, default: true }] });
    const puts = m.zendeskJson.mock.calls.filter((c) => c[2]?.method === "PUT").map((c) => [c[1], JSON.parse(c[2].body).variant]);
    expect(puts[0][0]).toContain("/variants/2");
    expect(puts[0][1].default).toBe(true);
    expect(puts[1][1]).not.toHaveProperty("default");
    expect(m.zendeskFetch).not.toHaveBeenCalled(); // o item em si não muda
  });
  it("placeholder e uso nas regras", () => {
    expect(placeholderOf({ name: "Snowboard Problem" })).toBe("{{dc.snowboard_problem}}");
    const sources = { Macros: [{ title: "A", actions: [{ value: "Oi {{ dc.saudacao }}" }] }, { title: "B", actions: [{ value: "{{dc.saudacao_2}}" }] }], Gatilhos: [] };
    expect(findPlaceholderUsage("{{dc.saudacao}}", sources)).toEqual([{ kind: "Macros", names: ["A"] }]);
  });
  it("valida variantes", () => {
    expect(variantErrors([pt, en])).toEqual([]);
    expect(variantErrors([{ ...pt, default: false }, { ...en, locale_id: 19, content: " " }])).toHaveLength(3);
  });
});
