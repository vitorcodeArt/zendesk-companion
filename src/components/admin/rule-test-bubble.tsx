"use client";

import type { Reply } from "@/lib/admin/rules/simulate";
import { cn } from "@/lib/utils";

/** Balão da conversa (simulada ou real). */
export function Bubble({ who, body, subject, side, kind }: { who: string; body: string; subject?: string; side: "left" | "right"; kind?: Reply["kind"] }) {
  return (
    <div className={cn("flex", side === "right" && "justify-end")}>
      <div className={cn("max-w-[85%] rounded-xl border border-line px-3 py-2 text-sm", side === "left" ? "bg-surface" : kind === "internal" ? "bg-warning-bg" : "bg-info-bg")}>
        <p className="text-xs font-semibold text-muted">{who}</p>
        {subject && <p className="font-semibold break-words">{subject}</p>}
        <p className={cn("max-h-60 overflow-y-auto break-words whitespace-pre-wrap", kind === "webhook" && "font-mono text-xs break-all")}>{body}</p>
      </div>
    </div>
  );
}
