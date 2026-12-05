"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const CloseCtx = createContext<() => void>(() => {});

/** Menu suspenso simples: fecha com Esc, clique fora ou ao escolher um item. */
export function Menu({
  trigger,
  children,
  align = "left",
  className,
  rootClassName,
}: {
  trigger: (p: { open: boolean; props: Record<string, unknown> }) => ReactNode;
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
  rootClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("relative", rootClassName)}>
      {trigger({
        open,
        props: { "aria-haspopup": "menu", "aria-expanded": open, "aria-controls": id, onClick: () => setOpen((o) => !o) },
      })}
      {open && (
        <CloseCtx.Provider value={() => setOpen(false)}>
          <div
            id={id}
            role="menu"
            className={cn(
              "absolute z-50 mt-2 max-h-80 min-w-56 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-line bg-surface p-1 text-text shadow-lg",
              align === "right" ? "right-0" : "left-0",
              className,
            )}
          >
            {children}
          </div>
        </CloseCtx.Provider>
      )}
    </div>
  );
}

const item =
  "flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-chip md:min-h-9 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sel-ring";

export function MenuItem({
  onSelect,
  selected,
  children,
}: {
  onSelect?: () => void;
  selected?: boolean;
  children: ReactNode;
}) {
  const close = useContext(CloseCtx);
  return (
    <button
      type="button"
      role="menuitem"
      aria-current={selected || undefined}
      className={cn(item, selected && "bg-sel-bg font-semibold")}
      onClick={() => {
        onSelect?.();
        close();
      }}
    >
      {children}
    </button>
  );
}

export function MenuLink({ href, children }: { href: string; children: ReactNode }) {
  const close = useContext(CloseCtx);
  return (
    <a role="menuitem" href={href} className={item} onClick={close}>
      {children}
    </a>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-3 py-1.5 text-xs font-semibold text-muted">{children}</p>;
}
