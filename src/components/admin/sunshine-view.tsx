"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuRefreshCw } from "react-icons/lu";
import { ConversationPicker, Messages, UserSummary } from "@/components/messaging/messaging-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ConversationDetail, Overview, UserDetail } from "@/lib/sunshine/types";
import { CopyButton } from "./account-editors";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import { adminFetch } from "./use-admin";

const card = "space-y-3 rounded-xl border border-line bg-surface p-4";

const TABS = [["integrations", "Integrações"], ["routing", "Switchboard e webhooks"], ["conversations", "Conversas"]] as const;
type Tab = (typeof TABS)[number][0];

/** Recursos da Sunshine Conversations da instância. Só leitura. */
export function SunshineView() {
  const { connectionId, subdomain } = useAdmin();
  const [tab, setTab] = useState<Tab>("integrations");
  const q = useQuery({
    queryKey: ["admin", connectionId, "messaging"],
    queryFn: ({ signal }) => adminFetch<{ configured: false } | ({ configured: true } & Overview)>(connectionId, "messaging", { signal }),
    staleTime: 60_000,
    retry: false,
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold">Sunshine</h1>
        <Button variant="outline" size="sm" disabled={q.isFetching} onClick={() => q.refetch()}>
          <LuRefreshCw aria-hidden className="size-4" /> Atualizar
        </Button>
      </header>
      {q.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : q.isError ? (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{q.error.message}</p>
      ) : !q.data.configured ? (
        <p className="text-sm">
          A Sunshine Conversations de {subdomain} não está configurada. Informe a chave em{" "}
          <Link href="/settings" className="font-semibold text-sel-ring underline">Configurações</Link>.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">{q.data.appName ?? "App sem nome"} · somente leitura</p>
          {q.data.warnings.map((w) => <p key={w} role="alert" className="rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">{w}</p>)}
          <div role="tablist" aria-label="Recursos da Sunshine" className="flex flex-wrap gap-1 border-b border-line">
            {TABS.map(([id, label]) => (
              <button
                key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`min-h-11 border-b-2 px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none ${tab === id ? "border-sel-ring text-text" : "border-transparent text-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "integrations" ? <Integrations channels={q.data.channels} /> : tab === "routing" ? <Routing data={q.data} /> : <Lookup />}
        </>
      )}
    </div>
  );
}

function Integrations({ channels }: { channels: Overview["channels"] }) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const found = channels.filter((c) => `${c.name ?? ""} ${c.type} ${c.id} ${c.phoneNumber ?? ""}`.toLowerCase().includes(q));
  const lines = found.map((c) => [c.id, c.name ?? "", c.type, c.status ?? "", c.phoneNumber ?? ""].join("\t"));

  return (
    <section aria-label="Integrações" className={card}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-bold">Integrações ({found.length}{q ? ` de ${channels.length}` : ""})</h2>
        {found.length > 0 && <CopyButton text={["id\tnome\ttipo\tstatus\ttelefone", ...lines].join("\n")} label="Copiar a lista de integrações" />}
      </div>
      <input type="search" aria-label="Buscar integração" className={control} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, tipo, ID ou telefone" />
      {found.length === 0 && <p className="text-sm text-muted">Nenhuma integração encontrada.</p>}
      <ul className="divide-y divide-line">
        {found.map((c) => (
          <li key={c.id} className="space-y-1 py-2 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{c.name ?? "(sem nome)"}</span>
              <Badge tone="neutral">{c.type}</Badge>
              {c.status && <Badge tone={c.status === "active" ? "success" : "warning"}>{c.status}</Badge>}
              {c.phoneNumber && <span>{c.phoneNumber}</span>}
            </p>
            <p className="flex flex-wrap items-center gap-2">
              <code className="text-xs break-all text-muted">{c.id}</code>
              <CopyButton text={c.id} label={`Copiar o ID de ${c.name ?? c.type}`} />
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Routing({ data }: { data: Overview }) {
  return (
    <>
      <section aria-label="Switchboard" className={card}>
        <h2 className="font-bold">Switchboard {data.switchboard && <Badge tone={data.switchboard.enabled ? "success" : "warning"}>{data.switchboard.enabled ? "ativo" : "desativado"}</Badge>}</h2>
        {!data.switchboard ? (
          <p className="text-sm text-muted">Nenhum switchboard.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.switchboard.responders.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-semibold">{r.name ?? r.id}</span>
                {r.type && <Badge tone="neutral">{r.type}</Badge>}
                {r.isDefault && <Badge tone="info">atende primeiro</Badge>}
                {r.next && <span className="text-muted">passa para {r.next}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Webhooks da Sunshine" className={card}>
        <h2 className="font-bold">Webhooks ({data.webhooks.length})</h2>
        <ul className="divide-y divide-line">
          {data.webhooks.map((w) => (
            <li key={w.id} className="space-y-1 py-2 text-sm">
              <p className="font-semibold break-all">{w.target}</p>
              <p className="text-xs break-words text-muted">{w.channel}{w.version ? ` · ${w.version}` : ""} · {w.triggers.join(", ")}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Busca de uma conversa ou de um usuário. Nada é guardado no app. */
function Lookup() {
  const { connectionId } = useAdmin();
  const [kind, setKind] = useState<"conversation" | "user">("conversation");
  const [value, setValue] = useState("");
  const [target, setTarget] = useState<{ kind: "conversation" | "user"; value: string } | null>(null);
  const [chosen, setChosen] = useState("");
  const get = <T,>(params: string, signal?: AbortSignal) => adminFetch<T>(connectionId, `messaging/lookup?${params}`, { signal });
  const user = useQuery({
    enabled: target?.kind === "user",
    queryKey: ["admin", connectionId, "messaging", "user", target?.value],
    queryFn: ({ signal }) => get<UserDetail>(`user=${encodeURIComponent(target!.value)}`, signal),
    retry: false,
  });
  const conversationId = target?.kind === "conversation" ? target.value : chosen;
  const conversation = useQuery({
    enabled: Boolean(conversationId),
    queryKey: ["admin", connectionId, "messaging", "conversation", conversationId],
    queryFn: ({ signal }) => get<ConversationDetail>(`conversation=${encodeURIComponent(conversationId)}`, signal),
    retry: false,
  });
  const error = (target?.kind === "user" && user.error) || (conversationId && conversation.error) || null;

  return (
    <section aria-label="Buscar conversa" className={card}>
      <h2 className="font-bold">Buscar conversa</h2>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => { e.preventDefault(); setChosen(""); setTarget({ kind, value: value.trim() }); }}
      >
        <select aria-label="Buscar por" className={`${control} sm:w-48`} value={kind} onChange={(e) => setKind(e.target.value as "conversation" | "user")}>
          <option value="conversation">ID da conversa</option>
          <option value="user">Usuário (ID ou externalId)</option>
        </select>
        <input aria-label="Identificador" className={control} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Cole o identificador" />
        <Button type="submit" disabled={!value.trim()}>Buscar</Button>
      </form>
      {error && <p role="alert" className="text-sm text-danger-fg">{error.message}</p>}
      {target?.kind === "user" && user.data && (
        <>
          <UserSummary detail={user.data} />
          <ConversationPicker conversations={user.data.conversations} value={chosen} onChange={setChosen} />
        </>
      )}
      {(user.isFetching || conversation.isFetching) && <p role="status" className="text-sm text-muted">Carregando…</p>}
      {conversationId && conversation.data && <Messages detail={conversation.data} />}
    </section>
  );
}
