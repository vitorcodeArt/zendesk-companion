"use client";

import { useState, useTransition } from "react";
import { LuEye, LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { connectWithApiToken } from "@/lib/zendesk/actions";

const inputCls =
  "w-full rounded-md border border-line bg-surface text-text px-3 py-2 text-base sm:text-sm min-h-11";

type Tab = "oauth" | "api";

export function ConnectInstance({
  oauthEnabled,
  prefill,
}: {
  oauthEnabled: boolean;
  prefill?: { subdomain: string; email: string };
}) {
  const [tab, setTab] = useState<Tab>(prefill ? "api" : "oauth");
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Conectar instância</h2>
      <div role="tablist" className="flex gap-1 border-b border-line">
        {(
          [
            ["oauth", "OAuth (sou admin / tenho OAuth client)"],
            ["api", "E-mail + API token"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 px-3 py-2 text-sm -mb-px border-b-2 ${
              tab === id ? "border-primary font-semibold text-text" : "border-transparent text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "oauth" ? <OAuthForm enabled={oauthEnabled} /> : <ApiTokenForm prefill={prefill} />}
    </section>
  );
}

function OAuthForm({ enabled }: { enabled: boolean }) {
  return (
    <form action="/api/zendesk/connect" method="get" className="space-y-3 max-w-md">
      {!enabled && (
        <p className="text-sm text-warning-fg">
          OAuth não configurado (defina ZENDESK_CLIENT_ID e ZENDESK_CLIENT_SECRET).
        </p>
      )}
      <label className="block text-sm">
        Subdomínio
        <input name="subdomain" required pattern="[a-z0-9\-]+" placeholder="minhaempresa" className={inputCls} />
      </label>
      <Button type="submit" disabled={!enabled}>Conectar com OAuth</Button>
    </form>
  );
}

function ApiTokenForm({ prefill }: { prefill?: { subdomain: string; email: string } }) {
  const [subdomain, setSubdomain] = useState(prefill?.subdomain ?? "");
  const [email, setEmail] = useState(prefill?.email ?? "");
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  function submit(replaceOAuth: boolean) {
    setError(null);
    setDone(false);
    start(async () => {
      const r = await connectWithApiToken({ subdomain, email, token }, { replaceOAuth });
      if (r.ok) {
        setToken("");
        setConfirm(false);
        setDone(true);
      } else if (r.needsConfirmation) {
        setConfirm(true);
      } else {
        setConfirm(false);
        setError(r.error);
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-3 max-w-md"
      autoComplete="off"
    >
      <label className="block text-sm">
        Subdomínio
        <input value={subdomain} onChange={(e) => setSubdomain(e.target.value)} required
          placeholder="minhaempresa" className={inputCls} />
      </label>
      <label className="block text-sm">
        E-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={inputCls} />
      </label>
      <label className="block text-sm">
        API token
        <div className="flex gap-2">
          <input type={show ? "text" : "password"} value={token} onChange={(e) => setToken(e.target.value)}
            required autoComplete="new-password" className={inputCls} />
          <Button type="button" variant="outline" onClick={() => setShow((s) => !s)}
            aria-label={show ? "Ocultar token" : "Mostrar token"}>
            {show ? <LuEyeOff aria-hidden className="size-4" /> : <LuEye aria-hidden className="size-4" />}
          </Button>
        </div>
      </label>
      <p className="text-xs text-muted">
        O token é gerado por um admin em Admin Center &gt; Apps e integrações &gt; APIs &gt; API da Zendesk.
        As chamadas serão feitas com as permissões do usuário do e-mail informado.
      </p>
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
      {done && <p role="status" className="text-sm text-success-fg">Conectado com sucesso.</p>}
      {confirm && (
        <div role="alertdialog" className="rounded-md border border-warning-fg bg-warning-bg p-3 text-sm space-y-2">
          <p>
            Já existe uma conexão OAuth para <b>{subdomain}</b>. Substituir por API token? Suas views,
            tickets em cache e notas serão mantidos.
          </p>
          <div className="flex gap-2">
            <Button type="button" disabled={pending} onClick={() => submit(true)}>Substituir</Button>
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>Cancelar</Button>
          </div>
        </div>
      )}
      <Button type="submit" disabled={pending}>{pending ? "Validando…" : "Conectar com API token"}</Button>
    </form>
  );
}
