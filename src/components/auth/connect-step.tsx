"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuEye, LuEyeOff, LuLoaderCircle } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Field, Input, SuffixInput } from "@/components/ui/input";
import { InfoNotice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { connectWithApiToken } from "@/lib/zendesk/actions";

type Mode = "oauth" | "token";

export function ConnectStep({ oauthEnabled, initialError }: { oauthEnabled: boolean; initialError?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("oauth");
  const [subdomain, setSubdomain] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [needsReplace, setNeedsReplace] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [pending, start] = useTransition();

  // Voltar do redirect OAuth pelo botão "voltar" restaura a página do cache.
  useEffect(() => {
    const reset = () => setRedirecting(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const loading = pending || redirecting;

  function submitToken(replaceOAuth: boolean) {
    setError(null);
    start(async () => {
      const r = await connectWithApiToken({ subdomain, email, token }, { replaceOAuth });
      if (r.ok) {
        setToken("");
        // já conectada antes: não há passo 2, vai direto para o painel dela
        if (r.existingId) router.push(`/?c=${encodeURIComponent(r.existingId)}`);
        else router.refresh(); // /connect passa a mostrar o passo 2
      } else {
        setNeedsReplace(Boolean(r.needsConfirmation));
        setError(r.error);
      }
    });
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-semibold text-sel-ring">Passo 1 de 2</p>
        <h2 className="text-2xl font-extrabold text-text">Conecte sua instância</h2>
        <p className="text-sm text-muted">Antes de entrar, a gente confirma com qual usuário da Zendesk você está conectado.</p>
      </header>

      <Segmented
        label="Método de conexão"
        value={mode}
        onChange={(m) => { setMode(m); setError(null); setNeedsReplace(false); }}
        options={[{ value: "oauth", label: "OAuth" }, { value: "token", label: "E-mail + API token" }]}
      />

      <form
        action={mode === "oauth" ? "/api/zendesk/connect" : undefined}
        method="get"
        autoComplete="off"
        onSubmit={(e) => {
          if (mode === "oauth") { setRedirecting(true); return; }
          e.preventDefault();
          submitToken(false);
        }}
        className="space-y-4"
      >
        <Field label="Subdomínio" htmlFor="subdomain">
          <SuffixInput
            id="subdomain" name="subdomain" suffix=".zendesk.com" required
            pattern="[a-zA-Z0-9\-]+" inputMode="url" autoCapitalize="none" placeholder="minhaempresa"
            value={subdomain} onChange={(e) => setSubdomain(e.target.value.trim())}
          />
        </Field>

        {mode === "token" ? (
          <>
            <Field label="E-mail do seu usuário" htmlFor="email">
              <Input id="email" type="email" required placeholder="voce@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="API token" htmlFor="token">
              <div className="relative">
                <Input
                  id="token" type={show ? "text" : "password"} required autoComplete="new-password"
                  placeholder="Cole o token aqui" className="pr-12"
                  value={token} onChange={(e) => setToken(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={show ? "Ocultar token" : "Mostrar token"}
                  aria-pressed={show}
                  onClick={() => setShow((s) => !s)}
                  className="absolute top-1/2 right-1 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:text-text focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none"
                >
                  {show ? <LuEyeOff aria-hidden className="size-4" /> : <LuEye aria-hidden className="size-4" />}
                </button>
              </div>
            </Field>
            <InfoNotice>
              O token é gerado por um admin. As chamadas usam as permissões do usuário do e-mail informado.
            </InfoNotice>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              Você será levado à Zendesk para autorizar e depois volta pra cá.
            </p>
            {!oauthEnabled && (
              <p className="text-sm text-warning-fg">
                OAuth não está configurado neste app. Use e-mail + API token.
              </p>
            )}
          </>
        )}

        {error && (
          <div role="alert" className="space-y-2 rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">
            <p>{error}</p>
            {needsReplace && (
              <Button variant="outline" size="sm" disabled={loading} onClick={() => submitToken(true)}>
                Substituir conexão OAuth
              </Button>
            )}
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={loading || (mode === "oauth" && !oauthEnabled)}>
          {loading && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
          {loading ? "Verificando…" : "Conectar e verificar"}
        </Button>
      </form>
    </div>
  );
}
