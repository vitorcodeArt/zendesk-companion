"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { setWorkConnection } from "@/lib/links/actions";
import { SunshineSettings, type SunshineView } from "./sunshine-settings";
import { disconnectConnection, setAdminReadOnly } from "@/lib/zendesk/actions";

export type ConnectionView = {
  id: string;
  subdomain: string;
  authType: "OAUTH" | "API_TOKEN";
  needsReconnect: boolean;
  zendeskEmail: string | null;
  zendeskRole: string | null;
  isAdminConnection: boolean;
  adminReadOnly: boolean;
  /** Usa OAuth client próprio (e não o global). */
  ownOAuthClient: boolean;
  sunshine: SunshineView | null;
};

export function ConnectionList({
  connections,
  workConnectionId,
  onUpdateToken,
}: {
  connections: ConnectionView[];
  workConnectionId: string | null;
  onUpdateToken?: (c: ConnectionView) => void;
}) {
  const [pending, start] = useTransition();
  const [warn, setWarn] = useState<string | null>(null);

  if (connections.length === 0) {
    return <p className="text-sm text-muted">Nenhuma instância conectada.</p>;
  }

  return (
    <ul className="space-y-3">
      {connections.map((c) => (
        <li key={c.id} className="rounded-xl border border-line bg-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{c.subdomain}.zendesk.com</span>
            <Badge tone="neutral">{c.authType === "OAUTH" ? "OAuth" : "API token"}</Badge>
            <Badge tone={c.needsReconnect ? "danger" : "success"}>{c.needsReconnect ? "precisa reconectar" : "ativo"}</Badge>
            {c.isAdminConnection && <Badge tone="info">Administração</Badge>}
            {c.id === workConnectionId && <Badge tone="info">Instância de trabalho</Badge>}
            {c.ownOAuthClient && <Badge tone="neutral">OAuth client próprio</Badge>}
            <span className="text-xs text-muted">{c.zendeskEmail} · {c.zendeskRole}</span>
          </div>
          {c.isAdminConnection && (
            <div className="space-y-2">
              {c.zendeskRole !== "admin" && (
                <p className="text-xs text-warning-fg">Seu papel nesta instância é “{c.zendeskRole}”: a área Admin ficará bloqueada.</p>
              )}
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
                <input
                  type="checkbox" defaultChecked={c.adminReadOnly} disabled={pending}
                  onChange={(e) => start(async () => { await setAdminReadOnly(c.id, e.target.checked); })}
                  className="size-5 accent-[#4C5FD5]"
                />
                Modo somente leitura no Admin (bloqueia qualquer escrita)
              </label>
            </div>
          )}
          {connections.length > 1 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
              <input
                type="checkbox" checked={c.id === workConnectionId} disabled={pending}
                onChange={(e) => start(async () => { await setWorkConnection(e.target.checked ? c.id : null); })}
                className="size-5 accent-[#4C5FD5]"
              />
              É a minha instância de trabalho (onde atendo os clientes)
            </label>
          )}
          <SunshineSettings key={c.sunshine?.appId ?? "none"} connectionId={c.id} subdomain={c.subdomain} current={c.sunshine} />
          <div className="flex flex-wrap gap-2">
            {c.authType === "API_TOKEN" ? (
              <Button size="sm" variant="outline" onClick={() => onUpdateToken?.(c)}>Atualizar token</Button>
            ) : (
              <a
                href={`/api/zendesk/connect?subdomain=${encodeURIComponent(c.subdomain)}`}
                className={buttonStyles({ size: "sm", variant: "outline" })}
              >
                Reconectar
              </a>
            )}
            <Button size="sm" variant="outline" className="text-danger-fg" disabled={pending}
              onClick={() => {
                if (!confirm(`Desconectar ${c.subdomain}? Isso apaga a conexão local, incluindo notas e cache.`)) return;
                start(async () => {
                  await disconnectConnection(c.id);
                  if (c.authType === "API_TOKEN") setWarn(c.subdomain);
                });
              }}>
              Desconectar
            </Button>
          </div>
        </li>
      ))}
      {warn && (
        <li role="status" className="text-sm text-warning-fg">
          Peça ao admin para revogar o token na Zendesk, se não for mais usado.
        </li>
      )}
    </ul>
  );
}
