"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removeSunshine, saveSunshine } from "@/lib/sunshine/actions";

export type SunshineView = { appId: string; keyId: string; appName: string | null };

const input = "min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-text sm:text-sm";

/** Chave da Conversations API da instância. O Secret nunca volta para a tela. */
export function SunshineSettings({ connectionId, subdomain, current }: { connectionId: string; subdomain: string; current: SunshineView | null }) {
  const [appId, setAppId] = useState(current?.appId ?? "");
  const [keyId, setKeyId] = useState(current?.keyId ?? "");
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const field = (label: string, value: string, set: (v: string) => void, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      <input className={input} value={value} onChange={(e) => set(e.target.value)} autoCapitalize="none" spellCheck={false} {...extra} />
    </label>
  );

  return (
    <details className="text-sm text-text">
      <summary className="min-h-9 cursor-pointer font-medium">
        Sunshine Conversations {current ? `· conectada${current.appName ? ` (${current.appName})` : ""}` : "· não configurada"}
      </summary>
      <form
        className="space-y-3 pt-2" autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const r = await saveSunshine({ connectionId, appId, keyId, secret });
            if (r.ok) setSecret("");
            setMessage(r.ok ? { ok: true, text: `Conectada${r.appName ? ` ao app ${r.appName}` : ""}.` } : { ok: false, text: r.error });
          });
        }}
      >
        <p className="text-xs text-muted">
          Um admin de {subdomain} gera a chave na Central de administração, em Apps e integrações → APIs → Conversations API.
          O app só faz leituras e guarda o Secret criptografado.
        </p>
        {field("App ID", appId, setAppId, { required: true })}
        {field("Key ID", keyId, setKeyId, { required: true, placeholder: "app_…" })}
        {field("Secret", secret, setSecret, { required: true, type: "password", autoComplete: "new-password", placeholder: current ? "Informe de novo para trocar" : "" })}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending}>{pending ? "Testando…" : "Testar e salvar"}</Button>
          {current && (
            <Button
              size="sm" variant="outline" className="text-danger-fg" disabled={pending}
              onClick={() => {
                if (!confirm(`Remover a chave da Sunshine de ${subdomain}?`)) return;
                start(async () => { await removeSunshine(connectionId); setAppId(""); setKeyId(""); setMessage(null); });
              }}
            >
              Remover
            </Button>
          )}
        </div>
        {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-success-fg" : "text-danger-fg"}>{message.text}</p>}
      </form>
    </details>
  );
}
