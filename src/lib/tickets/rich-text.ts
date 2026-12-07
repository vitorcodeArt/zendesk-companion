/** Texto formatado das respostas. Funções puras, usadas no editor e no servidor. */

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // a Vercel limita o corpo da requisição a 4,5 MB
export const MAX_IMAGES = 10;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** A Zendesk corta comentários acima de 64 kB sem avisar. */
export const MAX_HTML_BYTES = 60_000;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text: string): string {
  // código primeiro: o que está entre crases não recebe outra formatação
  return text
    .split(/(`[^`\n]+`)/)
    .map((part) =>
      part.length > 2 && part.startsWith("`") && part.endsWith("`")
        ? `<code>${escape(part.slice(1, -1))}</code>`
        : escape(part)
            .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
            .replace(/\*\*(?=\S)([^\n]*?\S)\*\*/g, "<strong>$1</strong>")
            .replace(/(^|[\s(])\*(?=\S)([^*\n]*?\S)\*(?=$|[\s).,;:!?])/g, "$1<em>$2</em>"),
    )
    .join("");
}

/** Texto do Claude (parágrafos, listas, **negrito**, links, código) em HTML. Todo o resto é escapado. */
export function textToHtml(text: string): string {
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  let code: string[] | null = null;
  const flush = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li><p>${inline(i)}</p></li>`).join("")}</${list.tag}>`);
    paragraph = [];
    list = null;
  };
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*```/.test(line)) {
      if (code) {
        out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
        code = null;
      } else {
        flush();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d{1,3}[.)]\s+(.*)$/.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const tag = bullet ? "ul" : "ol";
      if (paragraph.length || (list && list.tag !== tag)) flush();
      list ??= { tag, items: [] };
      list.items.push(item[1]);
    } else if (!line.trim()) {
      flush();
    } else {
      if (list) flush();
      paragraph.push(line.replace(/^#{1,6}\s+/, ""));
    }
  }
  if (code) out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
  flush();
  return out.join("");
}

const TAGS = new Set(["p", "br", "strong", "em", "u", "s", "code", "pre", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "hr", "a", "img"]);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'=<>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*)\s*\/?>/g;

function attribute(attrs: string, name: string): string | null {
  for (const m of attrs.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g)) {
    if (m[1].toLowerCase() === name) return m[2] ?? m[3] ?? m[4] ?? "";
  }
  return null;
}

const quote = (v: string) => v.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Anexo da própria instância: o único tipo de imagem aceito no envio. */
export const isAttachmentUrl = (src: string, subdomain: string) =>
  src.toLowerCase().startsWith(`https://${subdomain.toLowerCase()}.zendesk.com/attachments/`);

/**
 * Deixa só as tags de formatação. Links apenas http(s)/mailto; imagens apenas anexos da instância.
 * Qualquer outro "<" vira texto.
 */
export function sanitizeCommentHtml(html: string, subdomain: string): string {
  let out = "";
  let last = 0;
  const text = (s: string) => s.replace(/</g, "&lt;");
  const source = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "");
  for (const m of source.matchAll(TAG)) {
    out += text(source.slice(last, m.index));
    last = m.index + m[0].length;
    const [, closing, rawName, attrs] = m;
    const name = rawName.toLowerCase();
    if (!TAGS.has(name)) continue;
    if (closing) {
      out += name === "br" || name === "img" || name === "hr" ? "" : `</${name}>`;
    } else if (name === "a") {
      const href = attribute(attrs, "href") ?? "";
      out += /^(https?:\/\/|mailto:)/i.test(href) ? `<a href="${quote(href)}">` : "<a>";
    } else if (name === "img") {
      const src = attribute(attrs, "src") ?? "";
      if (isAttachmentUrl(src, subdomain)) out += `<img src="${quote(src)}" alt="${quote(attribute(attrs, "alt") ?? "")}">`;
    } else {
      out += `<${name}>`;
    }
  }
  return out + text(source.slice(last));
}

/** Há algo para enviar (texto ou imagem)? */
export const hasContent = (html: string) => /<img\b/i.test(html) || html.replace(/<[^>]*>|&nbsp;|\s/g, "").length > 0;
