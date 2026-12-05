import { describe, expect, it } from "vitest";
import { buildCommentsView, toPlainText, type RawComment } from "../comments";

const users = [
  { id: 1, name: "Cliente", role: "end-user" },
  { id: 2, name: "Agente", role: "agent" },
];
const c = (id: number, author: number, at: string, pub = true, body = `m${id}`): RawComment => ({
  id, author_id: author, public: pub, created_at: at, plain_body: body,
});

describe("buildCommentsView", () => {
  it("calcula últimas respostas e ignora notas internas do agente", () => {
    const v = buildCommentsView(
      [c(3, 2, "2026-12-03T10:00:00Z", false), c(2, 2, "2026-12-02T10:00:00Z"), c(1, 1, "2026-12-01T10:00:00Z"), c(4, 1, "2026-12-04T09:00:00Z", true, "Oi?")],
      users, 1,
    );
    expect(v.lastPublicAgentReplyAt).toBe("2026-12-02T10:00:00Z");
    expect(v.lastRequesterCommentAt).toBe("2026-12-04T09:00:00Z");
    expect(v.lastRequesterComment?.body).toBe("Oi?");
    expect(v.comments.map((x) => x.id)).toEqual([1, 2, 3, 4]); // antigo → recente
    expect(v.comments[2]).toMatchObject({ isPublic: false, authorRole: "agent" });
  });
  it("limita a 10 comentários (os mais recentes)", () => {
    const many = Array.from({ length: 15 }, (_, i) => c(i + 1, 2, `2026-12-01T10:${String(i).padStart(2, "0")}:00Z`));
    const v = buildCommentsView(many, users, 1);
    expect(v.comments).toHaveLength(10);
    expect(v.comments[9].id).toBe(15);
    expect(v.lastRequesterCommentAt).toBeNull();
  });
  it("texto plano a partir de html", () => {
    const raw = { id: 1, author_id: 1, public: true, created_at: "", html_body: "<p>Olá&nbsp;<b>mundo</b></p>" };
    expect(toPlainText(raw)).toBe("Olá mundo");
  });
});

describe("toPlainText – entidades", () => {
  it("decodifica &nbsp; e entidades também em plain_body", async () => {
    const { toPlainText } = await import("../comments");
    const out = toPlainText({
      id: 1, author_id: 1, public: true, created_at: "2026-01-01T00:00:00Z",
      plain_body: "Olá!\n&nbsp;\n&nbsp;\nIsso &amp; aquilo &#39;ok&#39;\n&nbsp;\n&nbsp;\n&nbsp;\nFim",
    });
    expect(out).toBe("Olá!\n\nIsso & aquilo 'ok'\n\nFim");
  });
});
