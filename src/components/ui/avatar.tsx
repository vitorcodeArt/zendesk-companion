import { cn } from "@/lib/utils";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export function Avatar({ name, className, onDark = false }: { name: string; className?: string; onDark?: boolean }) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
        onDark ? "bg-white text-[#1f1f1f]" : "bg-info-bg text-info-fg",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
