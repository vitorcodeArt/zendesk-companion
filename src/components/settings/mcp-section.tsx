"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuClipboardCopy, LuTriangleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { revokeMcpAuthorization } from "@/lib/mcp/actions";

export type McpAuthorizationRow = { id: string; clientName: string; createdAt: string; lastUsedAt: string | null };

const STEPS = [
  "No claude.ai, abra Configurações → Conectores.",
  "Clique em Adicionar → Custom (conector personalizado).",
  "Cole a URL do conector acima e confirme.",
  "Clique em Conectar: você volta para este app, confere as permissões e clica em Permitir.",
];

export function McpSection({
  connectorUrl, allowed, authorizations,
}: { connectorUrl: string; allowed: boolean; authorizations: McpAuthorizationRow[] }) {
  const router = useRouter();
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const [pending, start] = useTransition();

  async function copy() {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="space-y-5">
      {!allowed && (
        <p role="alert" className="flex gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
          <LuTriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          Seu e-mail não está em MCP_ALLOWED_EMAILS: o Claude não conseguirá se conectar até você ser incluído.
        </p>
      )}

      <div className="space-y-2">
        <label htmlFor="connector-url" className="text-sm font-semibold text-text">URL do conector</label>
        <div className="flex gap-2">
          <input
            id="connector-url" readOnly value={connectorUrl} onFocus={(e) => e.currentTarget.select()}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 font-mono text-sm text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
          />
          <Button variant="outline" onClick={copy}>
            {copied === "ok" ? <LuCheck aria-hidden className="size-4" /> : <LuClipboardCopy aria-hidden className="size-4" />}
            {copied === "ok" ? "Copiado" : "Copiar"}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="text-xs text-danger-fg empty:hidden">
          {copied === "failed" ? "Não foi possível copiar. Selecione o texto e copie manualmente." : null}
        </p>
      </div>

      <section aria-labelledby="mcp-steps" className="space-y-2">
        <h3 id="mcp-steps" className="text-sm font-semibold text-text">Como adicionar no claude.ai</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          {STEPS.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="text-xs text-muted">
          O Claude lê seus tickets e salva rascunhos e notas. Ele nunca envia nada ao cliente: os rascunhos aparecem no painel para você aprovar.
        </p>
      </section>

      <section aria-labelledby="mcp-auths" className="space-y-2">
        <h3 id="mcp-auths" className="text-sm font-semibold text-text">Autorizações ativas</h3>
        {authorizations.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma autorização ativa.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {authorizations.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text">{a.clientName}</p>
                  <p className="text-xs text-muted">
                    Criada em {a.createdAt} · {a.lastUsedAt ? `último uso ${a.lastUsedAt}` : "ainda não usada"}
                  </p>
                </div>
                <Button
                  variant="outline" size="sm" disabled={pending} aria-label={`Revogar autorização de ${a.clientName}`}
                  onClick={() => start(async () => { await revokeMcpAuthorization(a.id); router.refresh(); })}
                >
                  Revogar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
