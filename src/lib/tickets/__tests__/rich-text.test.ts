import { describe, expect, it } from "vitest";
import { hasContent, sanitizeCommentHtml, textToHtml } from "../rich-text";

describe("textToHtml", () => {
  it("converte parágrafos, listas, negrito, links e código", () => {
    expect(textToHtml("Olá **Ana**,\nsegue:\n\n- um\n- [dois](https://ex.com)\n\n1. três\n\nUse `a**b**`")).toBe(
      '<p>Olá <strong>Ana</strong>,<br>segue:</p><ul><li><p>um</p></li><li><p><a href="https://ex.com">dois</a></p></li></ul>' +
        "<ol><li><p>três</p></li></ol><p>Use <code>a**b**</code></p>",
    );
  });
  it("escapa HTML vindo do texto", () => {
    expect(textToHtml('<img src=x onerror="a()">')).toBe("<p>&lt;img src=x onerror=&quot;a()&quot;&gt;</p>");
    expect(textToHtml("```\n<b>\n```")).toBe("<pre><code>&lt;b&gt;</code></pre>");
  });
});

describe("sanitizeCommentHtml", () => {
  const clean = (h: string) => sanitizeCommentHtml(h, "acme");
  it("remove tags, atributos e destinos não permitidos", () => {
    expect(clean('<div style="x"><a href="javascript:alert(1)" target="_blank">x</a></div>')).toBe("<a>x</a>");
    expect(clean('<a href="https://ex.com/?a=1&amp;b=>" rel="x">ok</a>')).toBe('<a href="https://ex.com/?a=1&amp;b=&gt;">ok</a>');
    expect(clean('<img src="https://outro.com/attachments/a.png">')).toBe("");
    expect(clean('<img src="https://acme.zendesk.com.evil.com/attachments/a">')).toBe("");
    expect(clean("<style>p{}</style><iframe src=x></iframe><p>a</p>")).toBe("<p>a</p>");
  });
  it("um < solto vira texto", () => {
    expect(clean("<p>2 < 3</p><img src=x onerror=a()//")).toBe("<p>2 &lt; 3</p>&lt;img src=x onerror=a()//");
  });
  it("hasContent ignora marcação vazia", () => {
    expect(hasContent("<p> &nbsp;</p>")).toBe(false);
    expect(hasContent("<p><img src='a'></p>")).toBe(true);
  });
});
