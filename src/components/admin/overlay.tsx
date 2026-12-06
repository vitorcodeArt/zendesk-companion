"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LuX } from "react-icons/lu";
import { cn } from "@/lib/utils";

// Só o overlay do topo reage a Esc/Tab (um diálogo de confirmação aberto sobre o drawer, por exemplo).
const stack: symbol[] = [];

const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Base de Modal/Drawer: portal, Esc fecha, foco preso dentro e devolvido ao elemento que abriu. */
function Overlay({
  title, onClose, side, wide, children, footer, busy,
}: {
  title: string; onClose: () => void; side: "center" | "right"; wide?: boolean; children: ReactNode; footer?: ReactNode; busy?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // em ref: um re-render do pai (nova função onClose) não pode roubar o foco de quem está digitando
  const state = useRef({ onClose, busy });
  useEffect(() => {
    state.current = { onClose, busy };
  });

  useEffect(() => {
    const me = Symbol("overlay");
    stack.push(me);
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    (node?.querySelector<HTMLElement>("[data-autofocus]") ?? node)?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === "Escape" && !state.current.busy) {
        state.current.onClose();
      }
      if (e.key === "Tab" && node) {
        const els = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (els.length === 0) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      stack.splice(stack.indexOf(me), 1);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  return createPortal(
    <div className={cn("fixed inset-0 z-50 flex bg-black/50", side === "right" ? "justify-end" : "items-center justify-center p-3 sm:p-6")} onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cn(
          "flex max-h-full flex-col bg-surface text-text shadow-xl focus:outline-none",
          side === "right" ? cn("h-full w-full border-l border-line", wide ? "max-w-4xl" : "max-w-2xl") : cn("w-full rounded-2xl border border-line", wide ? "max-w-5xl" : "max-w-xl"),
        )}
      >
        <header className="flex items-center gap-3 border-b border-line px-5 py-3">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-bold">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="flex size-10 items-center justify-center rounded-lg hover:bg-chip focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none disabled:opacity-50">
            <LuX aria-hidden className="size-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export const Modal = (p: Omit<Parameters<typeof Overlay>[0], "side">) => <Overlay side="center" {...p} />;
export const Drawer = (p: Omit<Parameters<typeof Overlay>[0], "side">) => <Overlay side="right" {...p} />;
