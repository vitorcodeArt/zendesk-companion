import { KpiCard, type KpiTone } from "@/components/ui/kpi-card";
import type { Filter } from "@/lib/dashboard/derive";

type Counts = { open: number; breached: number; risk: number; stale: number; waiting: number };

const items: { id: Filter | null; label: string; hint: string; tone: KpiTone; key: keyof Counts; valueClass?: string }[] = [
  { id: null, label: "Em aberto", hint: "na sua visualização", tone: "neutral", key: "open" },
  { id: "breached", label: "SLA estourado", hint: "responder agora", tone: "danger", key: "breached", valueClass: "text-danger-fg" },
  { id: "risk", label: "SLA em risco", hint: "estoura em menos de 2h", tone: "warning", key: "risk", valueClass: "text-warning-fg" },
  { id: "stale", label: "Sem atualizar 4+ dias", hint: "aderência crítica", tone: "neutral", key: "stale" },
  { id: "waiting", label: "Cliente aguardando", hint: "cliente respondeu por último", tone: "info", key: "waiting" },
];

export function KpiRow({
  criticalDays,
  counts,
  filter,
  onChange,
  loading,
}: {
  criticalDays: number;
  counts: Counts | null;
  filter: Filter | null;
  onChange: (f: Filter | null) => void;
  loading: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-3 px-4 py-3">
      {items.map((it) => {
        const active = it.id === filter;
        return (
          <KpiCard
            key={it.label}
            className="flex-[1_1_150px] w-auto sm:flex-[1_1_180px]"
            valueClassName={it.valueClass}
            label={it.id === "stale" ? `Sem atualizar ${criticalDays}+ dias` : it.label}
            value={loading || !counts ? "–" : counts[it.key]}
            hint={it.hint}
            tone={it.tone}
            active={active}
            // clicar de novo limpa; "Em aberto" é o estado sem filtro
            onClick={() => onChange(it.id === null || active ? null : it.id)}
          />
        );
      })}
    </div>
  );
}
