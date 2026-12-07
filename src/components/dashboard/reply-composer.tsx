"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import Image from "@tiptap/extension-image";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { IconType } from "react-icons";
import {
  LuBold, LuCode, LuImage, LuItalic, LuLink, LuList, LuListOrdered, LuLoaderCircle, LuQuote, LuUnderline, LuUndo2,
} from "react-icons/lu";
import { Button } from "@/components/ui/button";
import type { SendResult } from "@/lib/tickets/actions";
import { hasContent, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES, textToHtml } from "@/lib/tickets/rich-text";
import { cn } from "@/lib/utils";

export type ReplyPayload = { html: string; body: string; uploads: string[]; isPublic: boolean };

const MARKDOWN = /\*\*|```|`[^`\n]+`|\]\(https?:|^\s*([-*•]|\d{1,3}[.)])\s/m;

const dataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

/** data: → Blob sem fetch (a CSP não permite conectar em data:). */
function toBlob(src: string): Blob {
  const [head, base64] = src.split(",", 2);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5).split(";")[0] });
}

/** Imagens coladas ficam só no navegador; sobem para a Zendesk aqui, já com o envio confirmado. */
async function uploadImages(html: string, connectionId: string, ticketId: number) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const uploads: string[] = [];
  for (const img of doc.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (!src.startsWith("data:")) continue;
    const blob = toBlob(src);
    const res = await fetch(`/api/tickets/${connectionId}/${ticketId}/uploads`, {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob,
    });
    const data = (await res.json().catch(() => ({}))) as { token?: string; url?: string; error?: string };
    if (!res.ok || !data.token || !data.url) throw new Error(data.error ?? "Não foi possível enviar a imagem.");
    img.setAttribute("src", data.url);
    uploads.push(data.token);
  }
  return { html: doc.body.innerHTML, uploads };
}

/**
 * Resposta formatada com imagens, pública ou nota interna. Nada sai daqui sem a confirmação;
 * durante a confirmação o editor trava e serve de prévia.
 */
export function ReplyComposer({
  label, connectionId, ticketId, requesterName, initialHtml = "", onChange, send, onSent, secondary,
}: {
  label: string;
  connectionId: string;
  ticketId: number;
  requesterName: string;
  initialHtml?: string;
  onChange?: (html: string) => void;
  send: (payload: ReplyPayload) => Promise<SendResult>;
  onSent?: () => void | Promise<unknown>;
  secondary: { label: string; busy?: boolean; onClick?: () => void };
}) {
  const [html, setHtml] = useState(initialHtml);
  const [isPublic, setPublic] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const editorRef = useRef<Editor | null>(null);

  async function addImages(files: File[]) {
    const editor = editorRef.current;
    if (!editor || !editor.isEditable) return;
    setNotice(null);
    for (const file of files) {
      const count = (editor.getHTML().match(/<img\b/g) ?? []).length;
      if (!IMAGE_TYPES.includes(file.type)) setNotice("Só imagens PNG, JPG, GIF ou WebP.");
      else if (file.size > MAX_IMAGE_BYTES) setNotice("Imagem maior que 4 MB.");
      else if (count >= MAX_IMAGES) setNotice(`No máximo ${MAX_IMAGES} imagens por resposta.`);
      else editor.chain().focus().setImage({ src: await dataUrl(file), alt: file.name }).createParagraphNear().run();
    }
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), Image.configure({ allowBase64: true })],
    content: initialHtml,
    editorProps: {
      attributes: {
        role: "textbox", "aria-multiline": "true", "aria-label": label,
        class: "rich min-h-36 p-3 text-base text-text focus:outline-none sm:text-sm",
      },
      // imagens de outros sites não são aceitas no envio: nem entram no editor
      transformPastedHTML: (pasted) => pasted.replace(/<img\b(?![^>]*\ssrc=["']data:)[^>]*>/gi, ""),
      handlePaste: (_view, event) => {
        const data = event.clipboardData;
        if (!data) return false;
        const text = data.getData("text/plain");
        const files = [...data.files].filter((f) => f.type.startsWith("image/"));
        if (files.length && !text) {
          void addImages(files);
          return true;
        }
        // resposta copiada do Claude em texto: vira formatação
        if (text && !data.getData("text/html") && MARKDOWN.test(text)) {
          editorRef.current?.commands.insertContent(textToHtml(text));
          return true;
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (!files.length) return false;
        event.preventDefault();
        void addImages(files);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => {
      const next = e.isEmpty ? "" : e.getHTML();
      setHtml(next);
      setConfirming(false);
      setSent(false);
      onChange?.(next);
    },
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);
  useEffect(() => {
    editor?.setEditable(!confirming, false);
  }, [editor, confirming]);

  const mutation = useMutation({
    mutationFn: async (v: { html: string; body: string; isPublic: boolean }) => {
      const uploaded = await uploadImages(v.html, connectionId, ticketId);
      return send({ ...v, ...uploaded });
    },
    onSuccess: async (r) => {
      if (!r.ok) return;
      setConfirming(false);
      setSent(true);
      // sem emitir "update", que apagaria o aviso de enviado (onSent limpa o texto guardado)
      editorRef.current?.commands.clearContent(false);
      setHtml("");
      await onSent?.();
    },
  });
  const error = notice ?? (mutation.data && !mutation.data.ok ? mutation.data.error : mutation.isError ? mutation.error.message : null);
  const busy = mutation.isPending || secondary.busy;
  const canSend = hasContent(html) && !busy;

  return (
    <div className="space-y-3">
      <fieldset className="flex flex-wrap gap-1" disabled={confirming}>
        <legend className="sr-only">Quem vê</legend>
        {([[true, "Resposta pública"], [false, "Nota interna"]] as const).map(([value, text]) => (
          <label
            key={text}
            className={cn(
              "inline-flex min-h-9 cursor-pointer items-center rounded-full px-3 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-sel-ring",
              isPublic === value ? (value ? "bg-info-bg text-info-fg" : "bg-warning-bg text-warning-fg") : "text-muted",
            )}
          >
            <input type="radio" className="sr-only" checked={isPublic === value} onChange={() => setPublic(value)} />
            {text}
          </label>
        ))}
      </fieldset>

      <div className={cn("overflow-hidden rounded-lg border bg-surface focus-within:ring-2 focus-within:ring-sel-ring", isPublic ? "border-line" : "border-warning-fg")}>
        {confirming ? (
          <p className="border-b border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted">Prévia</p>
        ) : (
          editor && <Toolbar editor={editor} onImages={addImages} />
        )}
        <EditorContent editor={editor} className="max-h-96 overflow-y-auto" />
      </div>

      {confirming ? (
        <div role="alertdialog" aria-label="Confirmar envio" className="space-y-3 rounded-lg border border-warning-fg bg-warning-bg p-3">
          <p className="text-sm font-semibold text-warning-fg">
            {isPublic ? `Enviar como comentário PÚBLICO para ${requesterName}?` : "Salvar como nota interna na Zendesk?"}
          </p>
          <p className="text-xs text-text">
            {isPublic ? `O cliente verá esta mensagem no ticket #${ticketId}.` : `O cliente não vê; a equipe vê no ticket #${ticketId}.`} Não dá para desfazer.
          </p>
          <div className="flex gap-2">
            <Button
              className="flex-1" disabled={!canSend}
              onClick={() => mutation.mutate({ html, body: editor!.getText().trim(), isPublic })}
            >
              {mutation.isPending && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
              {mutation.isPending ? "Enviando…" : "Confirmar envio"}
            </Button>
            <Button variant="outline" className="flex-1" disabled={mutation.isPending} onClick={() => setConfirming(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button className="flex-1" disabled={!canSend} onClick={() => { mutation.reset(); setNotice(null); setConfirming(true); }}>
            Aprovar e enviar
          </Button>
          <Button
            variant="outline" className="flex-1" disabled={busy || (!secondary.onClick && !html)}
            onClick={secondary.onClick ?? (() => editor?.commands.clearContent(true))}
          >
            {secondary.busy && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
            {secondary.label}
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
      {sent && <p role="status" className="text-sm text-success-fg">{isPublic ? "Resposta enviada ao cliente." : "Nota interna salva no ticket."}</p>}
    </div>
  );
}

function Tool({ name, icon: Icon, onClick, on }: { name: string; icon: IconType; onClick: () => void; on?: boolean }) {
  return (
    <button
      type="button" aria-label={name} title={name} aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md hover:bg-line focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none",
        on ? "bg-chip text-sel-ring" : "text-text",
      )}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

function Toolbar({ editor, onImages }: { editor: Editor; onImages: (files: File[]) => void }) {
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"),
      bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), quote: e.isActive("blockquote"),
      code: e.isActive("codeBlock"), link: e.isActive("link"),
    }),
  });
  const chain = () => editor.chain().focus();
  const applyLink = () => {
    const href = url.trim() && !/^(https?:\/\/|mailto:)/i.test(url.trim()) ? `https://${url.trim()}` : url.trim();
    if (!href) chain().unsetLink().run();
    else if (editor.state.selection.empty) chain().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
    else chain().setLink({ href }).run();
    setLinking(false);
  };

  return (
    <div className="border-b border-line bg-surface-2">
      <div role="toolbar" aria-label="Formatação" className="flex flex-wrap gap-0.5 p-1">
        <Tool name="Negrito" icon={LuBold} onClick={() => chain().toggleBold().run()} on={active.bold} />
        <Tool name="Itálico" icon={LuItalic} onClick={() => chain().toggleItalic().run()} on={active.italic} />
        <Tool name="Sublinhado" icon={LuUnderline} onClick={() => chain().toggleUnderline().run()} on={active.underline} />
        <Tool name="Lista" icon={LuList} onClick={() => chain().toggleBulletList().run()} on={active.bullet} />
        <Tool name="Lista numerada" icon={LuListOrdered} onClick={() => chain().toggleOrderedList().run()} on={active.ordered} />
        <Tool name="Citação" icon={LuQuote} onClick={() => chain().toggleBlockquote().run()} on={active.quote} />
        <Tool name="Bloco de código" icon={LuCode} onClick={() => chain().toggleCodeBlock().run()} on={active.code} />
        <Tool name="Link" icon={LuLink} onClick={() => { setUrl(String(editor.getAttributes("link").href ?? "")); setLinking((v) => !v); }} on={active.link} />
        <Tool name="Inserir imagem" icon={LuImage} onClick={() => file.current?.click()} />
        <Tool name="Desfazer" icon={LuUndo2} onClick={() => chain().undo().run()} />
        <input
          ref={file} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden aria-label="Arquivo de imagem"
          onChange={(e) => { onImages([...(e.target.files ?? [])]); e.target.value = ""; }}
        />
      </div>
      {linking && (
        <div className="flex gap-2 p-2 pt-0">
          <input
            autoFocus aria-label="Endereço do link" placeholder="https://… (vazio remove)" value={url}
            className="min-h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-2 text-sm text-text"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") applyLink(); if (e.key === "Escape") { e.stopPropagation(); setLinking(false); } }}
          />
          <Button size="sm" variant="outline" onClick={applyLink}>Aplicar</Button>
        </div>
      )}
    </div>
  );
}
