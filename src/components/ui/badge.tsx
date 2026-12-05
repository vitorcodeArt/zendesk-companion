import type { HTMLAttributes, ReactNode } from "react";
import type { IconType } from "react-icons";
import { cn } from "@/lib/utils";

export type Tone = "danger" | "warning" | "success" | "neutral" | "info";

export const toneClasses: Record<Tone, string> = {
  danger: "bg-danger-bg text-danger-fg",
  warning: "bg-warning-bg text-warning-fg",
  success: "bg-success-bg text-success-fg",
  neutral: "bg-neutral-bg text-neutral-fg",
  info: "bg-info-bg text-info-fg",
};

/** O selo sempre tem texto: a cor nunca é o único indicador. */
export function Badge({
  tone = "neutral",
  icon: Icon,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone; icon?: IconType; children: ReactNode }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold", toneClasses[tone], className)}
      {...props}
    >
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
      {children}
    </span>
  );
}
