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

function AdminCheckbox({ checked, onChange, name }: { checked?: boolean; onChange?: (v: boolean) => void; name?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-text">
      <input
        type="checkbox" name={name} checked={checked} onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="mt-0.5 size-5 shrink-0 accent-[#4C5FD5]"
      />
      <span>
        <b>Conexão de administração</b>
        <span className="block text-xs text-muted">
          Habilita a área Admin (só funciona se o seu papel na Zendesk for admin). Com OAuth, pede o escopo “read write”.
        </span>
      </span>
    </label>
  );
}

function OAuthForm({ enabled }: { enabled: boolean }) {
  const [clientId, setClientId] = useState("");
  const canSubmit = enabled || clientId.trim().length > 0;
  return (
    // POST: o Client Secret vai no corpo, nunca na URL
    <form action="/api/zendesk/connect" method="post" className="space-y-3 max-w-md" autoComplete="off">
      {!canSubmit && (
        <p className="text-sm text-warning-fg">
          Sem OAuth client global (ZENDESK_CLIENT_ID e ZENDESK_CLIENT_SECRET). Informe o Client ID e o Client Secret da instância abaixo.
        </p>
      )}
      <label className="block text-sm">
        Subdomínio
        <input name="subdomain" required pattern="[a-z0-9\-]+" placeholder="minhaempresa" className={inputCls} />
      </label>
      <AdminCheckbox name="admin" />
      <details className="rounded-md border border-line p-3 text-sm">
        <summary className="min-h-9 cursor-pointer font-medium">OAuth client desta instância (opcional)</summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted">
            Se ficar vazio, usa o OAuth client global do app. O Client Secret é guardado criptografado.
          </p>
          <label className="block text-sm">
            Client ID
            <input name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" className={inputCls} />
          </label>
          <label className="block text-sm">
            Client Secret
            <input name="clientSecret" type="password" autoComplete="new-password" className={inputCls} />
          </label>
        </div>
      </details>
      <Button type="submit" disabled={!canSubmit}>Conectar com OAuth</Button>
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
  const [admin, setAdmin] = useState(false);
  const [pending, start] = useTransition();

  function submit(replaceOAuth: boolean) {
    setError(null);
    setDone(false);
    start(async () => {
      const r = await connectWithApiToken({ subdomain, email, token, admin }, { replaceOAuth });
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
      <AdminCheckbox checked={admin} onChange={setAdmin} />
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
