import { cn } from "@/lib/utils";

export function scoreColor(score: number) {
  if (score >= 80) return "bg-danger-fg";
  if (score >= 50) return "bg-warning-fg";
  return "bg-success-fg";
}

/** Barra 44×6 + número (o número garante que a cor não é o único indicador). */
export function ScoreBar({ score, className }: { score: number; className?: string }) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-label={`Score ${value}`}
        className="h-1.5 w-11 overflow-hidden rounded-full bg-track"
      >
        <span className={cn("block h-full rounded-full", scoreColor(value))} style={{ width: `${value}%` }} />
      </span>
      <span className="text-sm font-semibold text-text tabular-nums">{value}</span>
    </span>
  );
}
