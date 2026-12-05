import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KpiTone = "danger" | "warning" | "success" | "neutral" | "info" | "primary";

const dot: Record<KpiTone, string> = {
  danger: "bg-danger-fg",
  warning: "bg-warning-fg",
  success: "bg-success-fg",
  neutral: "bg-neutral-fg",
  info: "bg-info-fg",
  primary: "bg-primary",
};

export function KpiCard({
  label,
  value,
  hint,
  tone = "neutral",
  active = false,
  valueClassName,
  className,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value"> & {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: KpiTone;
  active?: boolean;
  valueClassName?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "flex min-h-11 w-full flex-col items-start gap-1 rounded-xl border bg-surface p-4 text-left transition-colors duration-150",
        "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        active ? "border-sel-ring p-[15px] border-2" : "border-line",
        className,
      )}
      {...props}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-muted">
        <span aria-hidden className={cn("size-2 rounded-full", dot[tone])} />
        {label}
      </span>
      <span className={cn("text-[30px] leading-9 font-bold tabular-nums", valueClassName ?? "text-text")}>{value}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </button>
  );
}
