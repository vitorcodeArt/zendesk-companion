import { describe, expect, it } from "vitest";
import { aiConfigFor, classifySupport, type SupportComment } from "../support-type";

const CUSTOMER = 1, AGENT = 2, BOT = 3;
const users = [
  { id: CUSTOMER, name: "Cliente", role: "end-user" },
  { id: AGENT, name: "Ana", role: "agent" },
  { id: BOT, name: "Assistente Virtual", role: "agent" },
];
const config = { users: [String(BOT)], tagPrefixes: ["bot_"] };
const msg = (author_id: number, minute: number, extra: Partial<SupportComment> = {}): SupportComment =>
  ({ author_id, created_at: `2026-01-01T10:${String(minute).padStart(2, "0")}:00Z`, ...extra });
const classify = (comments: SupportComment[], tags: string[] = [], cfg = config) => classifySupport(comments, users, { requesterId: CUSTOMER, tags }, cfg);

describe("classifySupport", () => {
  it("humano: só agentes responderam", () => {
    expect(classify([msg(CUSTOMER, 0), msg(AGENT, 5)])).toEqual({ supportType: "humano", firstHumanReplyAt: "2026-01-01T10:05:00Z", botMessages: 0, humanMessages: 1 });
  });

  it("ia: só o bot respondeu", () => {
    expect(classify([msg(CUSTOMER, 0), msg(BOT, 1), msg(BOT, 2)])).toEqual({ supportType: "ia", firstHumanReplyAt: null, botMessages: 2, humanMessages: 0 });
  });

  it("ia_depois_humano: o bot respondeu e depois transbordou", () => {
    expect(classify([msg(AGENT, 9), msg(CUSTOMER, 0), msg(BOT, 1)])).toMatchObject({ supportType: "ia_depois_humano", firstHumanReplyAt: "2026-01-01T10:09:00Z" });
  });

  it("bot que só aparece depois do humano não vira transbordo", () => {
    expect(classify([msg(AGENT, 1), msg(BOT, 9)]).supportType).toBe("humano");
  });

  it("sem_resposta: só o cliente, notas internas e automações", () => {
    const automation = msg(-1, 3, { via: { channel: "rule" } });
    expect(classify([msg(CUSTOMER, 0), msg(AGENT, 2, { public: false }), automation]).supportType).toBe("sem_resposta");
  });

  it("reconhece o bot pela tag do ticket", () => {
    expect(classify([msg(CUSTOMER, 0)], ["bot_resolvido"]).supportType).toBe("ia");
    expect(classify([msg(AGENT, 1)], ["bot_transbordo"]).supportType).toBe("ia_depois_humano");
    expect(classify([msg(AGENT, 1)], ["robot_x"]).supportType).toBe("humano");
  });

  it("reconhece o bot pelo via", () => {
    for (const via of [{ channel: "answer_bot_for_web_widget" }, { source: { rel: "ai_agent" } }, { source: { from: { name: "Answer Bot" } } }]) {
      expect(classify([msg(AGENT, 1, { via })]).supportType).toBe("ia");
    }
    expect(classify([msg(-1, 1, { via: { channel: "native_messaging" } })]).supportType).toBe("ia");
  });

  it("reconhece o bot pela lista, por id ou nome, e pela marca no usuário", () => {
    expect(classify([msg(BOT, 1)]).supportType).toBe("ia");
    expect(classify([msg(BOT, 1)], [], { ...config, users: ["assistente virtual"] }).supportType).toBe("ia");
    expect(classify([msg(BOT, 1)], [], { ...config, users: [] }).supportType).toBe("humano");
    const marked = classifySupport([msg(7, 1)], [{ id: 7, role: "end-user", tags: ["bot"] }], { requesterId: CUSTOMER, tags: [] }, config);
    expect(marked.supportType).toBe("ia");
  });

  it("outro cliente em cópia não conta como atendimento", () => {
    const cc = classifySupport([msg(8, 1)], [{ id: 8, role: "end-user" }], { requesterId: CUSTOMER, tags: [] }, config);
    expect(cc.supportType).toBe("sem_resposta");
  });
});

describe("support_type da Zendesk", () => {
  const withType = (comments: SupportComment[], zendeskSupportType: string, channel = "native_messaging", tags: string[] = []) =>
    classifySupport(comments, users, { requesterId: CUSTOMER, tags, channel, zendeskSupportType }, { ...config, users: [] });

  it("ai_agent é IA, mesmo que o bot escreva com um usuário de agente", () => {
    expect(withType([msg(AGENT, 1), msg(AGENT, 2)], "ai_agent")).toEqual({ supportType: "ia", firstHumanReplyAt: null, botMessages: 2, humanMessages: 0 });
  });

  it("agent na mensageria: o bot sozinho nos comentários significa transbordo ainda sem resposta", () => {
    expect(withType([msg(CUSTOMER, 0)], "agent", "native_messaging", ["bot_x"]).supportType).toBe("ia_depois_humano");
    expect(withType([msg(AGENT, 1)], "agent").supportType).toBe("humano");
    expect(withType([msg(CUSTOMER, 0)], "agent").supportType).toBe("sem_resposta");
  });

  it("agent fora da mensageria não muda a dedução", () => {
    expect(withType([msg(CUSTOMER, 0)], "agent", "email", ["bot_x"]).supportType).toBe("ia");
  });
});

describe("aiConfigFor", () => {
  const raw = JSON.stringify({ "*": { users: [1] }, acme: { users: ["Bot X"], tagPrefixes: ["ia_"] } });

  it("junta o geral com o da instância", () => {
    expect(aiConfigFor("acme", raw)).toEqual({ users: ["1", "Bot X"], tagPrefixes: ["ia_"] });
    expect(aiConfigFor("outra", raw)).toEqual({ users: ["1"], tagPrefixes: ["bot_"] });
  });

  it("usa o padrão sem config ou com JSON quebrado", () => {
    expect(aiConfigFor("acme", "")).toEqual({ users: [], tagPrefixes: ["bot_"] });
    expect(aiConfigFor("acme", "{nao")).toEqual({ users: [], tagPrefixes: ["bot_"] });
  });
});
