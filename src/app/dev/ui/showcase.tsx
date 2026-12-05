import { LuCircleAlert, LuCircleCheck, LuInfo, LuTriangleAlert } from "react-icons/lu";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { KpiCard } from "@/components/ui/kpi-card";
import { ScoreBar } from "@/components/ui/score-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h3 className="text-sm font-semibold text-muted">{title}</h3>
    {children}
  </section>
);

export function Showcase() {
  return (
    <div className="space-y-8">
      <Section title="Button">
        <div className="flex flex-wrap items-center gap-3">
          {(["sm", "md", "lg"] as const).map((s) => (
            <Button key={s} size={s}>Primary {s}</Button>
          ))}
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Disabled</Button>
          <span className="flex items-center gap-2 rounded-lg bg-header p-2">
            <Button variant="onDark">On dark</Button>
            <ThemeToggle onDark />
          </span>
          <ThemeToggle />
        </div>
      </Section>

      <Section title="Badge">
        <div className="flex flex-wrap gap-2">
          <Badge tone="danger" icon={LuCircleAlert}>Vencido</Badge>
          <Badge tone="warning" icon={LuTriangleAlert}>Em risco</Badge>
          <Badge tone="success" icon={LuCircleCheck}>No prazo</Badge>
          <Badge tone="neutral">Pendente</Badge>
          <Badge tone="info" icon={LuInfo}>Novo</Badge>
        </div>
      </Section>

      <Section title="KpiCard">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard label="Vencidos" value={12} hint="SLA estourado" tone="danger" />
          <KpiCard label="Em risco" value={7} hint="< 2h" tone="warning" active />
          <KpiCard label="No prazo" value={48} hint="hoje" tone="success" />
          <KpiCard label="Total" value={67} tone="primary" />
        </div>
      </Section>

      <Section title="ScoreBar · Avatar · Card">
        <Card className="flex flex-wrap items-center gap-6 p-4">
          <ScoreBar score={92} />
          <ScoreBar score={64} />
          <ScoreBar score={20} />
          <Avatar name="Ana Souza" />
          <Avatar name="Carlos" />
        </Card>
      </Section>

      <Section title="Skeleton">
        <Card className="space-y-2 p-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </Card>
      </Section>

      <Section title="EmptyState · ErrorState">
        <div className="grid gap-3 md:grid-cols-2">
          <EmptyState
            title="Nenhum ticket"
            description="Adicione uma view para começar a acompanhar."
            action={<Button variant="outline">Adicionar view</Button>}
          />
          <ErrorState reconnectHref="/settings" />
        </div>
      </Section>
    </div>
  );
}
