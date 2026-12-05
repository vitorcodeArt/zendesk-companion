"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { LuDownload, LuPlus, LuTrash2 } from "react-icons/lu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { addTrackedView, removeTrackedView, saveRules, setDefaultView } from "@/lib/settings/actions";
import { importViews } from "@/lib/zendesk/actions";
import { cn } from "@/lib/utils";

export function SettingsCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-4 p-6">
      <header className="space-y-1">
        <h2 className="text-base font-bold text-text">{title}</h2>
        {description && <p className="text-sm text-muted">{description}</p>}
      </header>
      {children}
    </Card>
  );
}

export type ViewRow = { id: string; zendeskViewId: string; title: string; isDefault: boolean };
export type ConnectionViews = { id: string; subdomain: string; views: ViewRow[] };

export function ViewsSection({ connections }: { connections: ConnectionViews[] }) {
  if (connections.length === 0) {
    return <p className="text-sm text-muted">Conecte uma instância para cadastrar views.</p>;
  }
  return (
    <div className="space-y-6">
      {connections.map((c) => <ConnectionViewsBlock key={c.id} conn={c} />)}
    </div>
  );
}

function ConnectionViewsBlock({ conn }: { conn: ConnectionViews }) {
  const router = useRouter();
  const [viewId, setViewId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
        router.refresh();
      } catch {
        setError("Não foi possível concluir a ação.");
      }
    });

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-text">{conn.subdomain}.zendesk.com</h3>
      {conn.views.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">Nenhuma view acompanhada.</p>
      ) : (
        <ul className="space-y-2">
          {conn.views.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-text">{v.title}</span>
                <span className="text-xs text-muted">ID {v.zendeskViewId}</span>
              </span>
              {v.isDefault ? (
                <Badge tone="info">Padrão</Badge>
              ) : (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setDefaultView(v.id))}>
                  Definir como padrão
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="max-sm:min-w-11"
                aria-label={`Remover view ${v.title}`}
                disabled={pending}
                onClick={() => {
                  if (confirm(`Remover a view "${v.title}"?`)) run(() => removeTrackedView(v.id));
                }}
              >
                <LuTrash2 aria-hidden className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await addTrackedView(conn.id, viewId);
            if (r.ok) {
              setViewId("");
              router.refresh();
            } else setError(r.error);
          });
        }}
      >
        <div className="min-w-40 flex-1">
          <Field label="Cadastrar view pelo ID" htmlFor={`view-${conn.id}`}>
            <Input
              id={`view-${conn.id}`} inputMode="numeric" placeholder="ex.: 360012345678" value={viewId}
              onChange={(e) => setViewId(e.target.value)} required
            />
          </Field>
        </div>
        <Button type="submit" disabled={pending}>
          <LuPlus aria-hidden className="size-4" /> Cadastrar
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => importViews(conn.id))}>
          <LuDownload aria-hidden className="size-4" /> Importar da Zendesk
        </Button>
      </form>
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
    </div>
  );
}

export function RulesSection({ initial }: { initial: { warnDays: number; criticalDays: number; businessDays: boolean } }) {
  const [warn, setWarn] = useState(String(initial.warnDays));
  const [crit, setCrit] = useState(String(initial.criticalDays));
  const [biz, setBiz] = useState(initial.businessDays);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveRules({ warnDays: Number(warn), criticalDays: Number(crit), businessDays: biz });
          setMsg(r.ok ? { ok: true, text: "Regras salvas." } : { ok: false, text: r.error });
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Atenção a partir de (dias sem atualizar)" htmlFor="warnDays">
          <Input id="warnDays" type="number" min={1} max={30} inputMode="numeric" value={warn} onChange={(e) => setWarn(e.target.value)} required />
        </Field>
        <Field label="Crítico a partir de (dias sem atualizar)" htmlFor="criticalDays">
          <Input id="criticalDays" type="number" min={2} max={60} inputMode="numeric" value={crit} onChange={(e) => setCrit(e.target.value)} required />
        </Field>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
        <input type="checkbox" checked={biz} onChange={(e) => setBiz(e.target.checked)} className="size-5 accent-[#4C5FD5]" />
        Contar somente dias úteis (ignora sábados e domingos)
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar regras"}</Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={cn("text-sm", msg.ok ? "text-success-fg" : "text-danger-fg")}>{msg.text}</p>
        )}
      </div>
    </form>
  );
}

export function ThemeSection() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="max-w-sm">
      <Segmented
        label="Tema"
        value={(theme ?? "system") as "system" | "light" | "dark"}
        onChange={setTheme}
        options={[
          { value: "system", label: "Sistema" },
          { value: "light", label: "Claro" },
          { value: "dark", label: "Escuro" },
        ]}
      />
    </div>
  );
}
