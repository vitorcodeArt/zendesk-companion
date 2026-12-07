"use client";

import type { ConversationDetail, MessagingClient, UserDetail } from "@/lib/sunshine/types";
import { cn } from "@/lib/utils";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
const INFO: Record<string, string> = {
  currentUrl: "Página", currentTitle: "Título", os: "Sistema", osVersion: "Versão", appName: "App", appVersion: "Versão do app",
  devicePlatform: "Plataforma", browserLanguage: "Idioma", vendor: "Fabricante", sdkVersion: "SDK",
};

export async function messagingFetch<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Falha na requisição.");
  return data as T;
}

export function Clients({ clients }: { clients: MessagingClient[] }) {
  if (!clients.length) return <p className="text-sm text-muted">Nenhum canal registrado.</p>;
  return (
    <ul className="space-y-1.5">
      {clients.map((c, i) => (
        <li key={i} className="text-sm break-words">
          <strong>{c.type}</strong>
          {c.name || c.externalId ? ` · ${c.name ?? c.externalId}` : ""}
          {c.name && c.externalId && c.externalId !== c.name ? ` (${c.externalId})` : ""}
          {c.lastSeen && <span className="text-xs text-muted"> · visto em {when(c.lastSeen)}</span>}
          {Object.entries(c.info).map(([k, v]) => <span key={k} className="block text-xs text-muted">{INFO[k] ?? k}: {v}</span>)}
        </li>
      ))}
    </ul>
  );
}

export function UserSummary({ detail }: { detail: UserDetail }) {
  const u = detail.user;
  return (
    <div className="space-y-2">
      <p className="text-sm break-all">
        <strong>{u.name ?? "Sem nome"}</strong>{u.email ? ` · ${u.email}` : ""}
        <span className="block text-xs text-muted">
          ID {u.id}{u.externalId ? ` · externalId ${u.externalId}` : ""} · {u.authenticated ? "autenticado" : "não autenticado"}
        </span>
      </p>
      <Clients clients={detail.clients} />
    </div>
  );
}

/** Mensagens e quem está com a conversa. Textos de terceiros: exibidos como texto puro. */
export function Messages({ detail }: { detail: ConversationDetail }) {
  const c = detail.conversation;
  return (
    <div className="space-y-2">
      <p className="text-xs break-all text-muted">
        Conversa {c.id}
        {c.activeResponder ? ` · com ${c.activeResponder}` : ""}
        {c.pendingResponder ? ` · aguardando ${c.pendingResponder}` : ""}
      </p>
      {detail.hasOlder && <p className="text-xs text-muted">Mostrando as 100 mensagens mais recentes.</p>}
      <ul className="max-h-96 space-y-2 overflow-y-auto">
        {detail.messages.length === 0 && <li className="text-sm text-muted">Sem mensagens.</li>}
        {detail.messages.map((m) => (
          <li key={m.id} className={cn("space-y-1 rounded-lg p-2", m.fromUser ? "mr-6 bg-surface-2" : "ml-6 border border-line")}>
            <p className="text-xs text-muted">
              <span className="font-semibold text-text">{m.author ?? (m.fromUser ? "Usuário" : "Empresa")}</span>
              {m.channel ? ` · ${m.channel}` : ""} · {when(m.at)}
            </p>
            {m.text && <p className="text-sm break-words whitespace-pre-wrap">{m.text}</p>}
            {m.mediaUrl && <a href={m.mediaUrl} target="_blank" rel="noreferrer noopener" className="text-sm font-semibold text-sel-ring underline">Abrir anexo ({m.type})</a>}
            {!m.text && !m.mediaUrl && <p className="text-sm text-muted">[{m.type}]</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ConversationPicker({ conversations, value, onChange }: { conversations: UserDetail["conversations"]; value: string; onChange: (id: string) => void }) {
  if (!conversations.length) return <p className="text-sm text-muted">Nenhuma conversa.</p>;
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-xs text-muted">Conversa ({conversations.length})</span>
      <select className="min-h-9 w-full rounded-md border border-line bg-surface px-2 text-sm text-text" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Escolha para ler as mensagens</option>
        {conversations.map((c) => (
          <option key={c.id} value={c.id}>{c.name ?? (c.isDefault ? "Conversa principal" : c.id)}{c.lastUpdatedAt ? ` · ${when(c.lastUpdatedAt)}` : ""}</option>
        ))}
      </select>
    </label>
  );
}
