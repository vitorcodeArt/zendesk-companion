"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LuExternalLink, LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { parseTicketRef, parseTicketSubdomain } from "@/lib/admin/ask";
import { CopyButton } from "./account-editors";
import { useAdmin } from "./admin-context";
import { control } from "./controls";
import { ResultSummary, type ResultLine } from "./job-progress";
import { Modal } from "./overlay";
import { adminFetch } from "./use-admin";
import { useInstances } from "./use-instances";

/** Fluxo manual: monta o contexto para colar no claude.ai e recebe a resposta de volta como proposta. */
export function AskClaude({ resource, id, name, ticket, label = "Pedir ao Claude" }: {
  resource: string; id?: string; name: string;
  /** Ticket já conhecido (pedido feito a partir do painel). */
  ticket?: { id: string; instance: string };
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <LuSparkles aria-hidden className="size-4" /> {label}
      </Button>
      {open && <AskDialog resource={resource} id={id} name={name} initialTicket={ticket} onClose={() => setOpen(false)} />}
    </>
  );
}

function AskDialog({ resource, id, name, initialTicket, onClose }: {
  resource: string; id?: string; name: string; initialTicket?: { id: string; instance: string }; onClose: () => void;
}) {
  const { connectionId, subdomain } = useAdmin();
  const instances = useInstances().data;
  const qc = useQueryClient();
  const [request, setRequest] = useState("");
  const [ticket, setTicket] = useState(initialTicket?.id ?? "");
  const [chosenInstance, setChosenInstance] = useState(initialTicket?.instance ?? "");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [results, setResults] = useState<ResultLine[] | null>(null);
  const [busy, setBusy] = useState<"prompt" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ticketId = ticket.trim() ? parseTicketRef(ticket) : undefined;
  // endereço colado > escolha > instância de trabalho > esta instância
  const work = instances?.instances.find((i) => i.id === instances.workConnectionId)?.subdomain;
  const ticketInstance = parseTicketSubdomain(ticket) ?? (chosenInstance || work || subdomain);
  const ticketBody = ticketId ? { ticketId, ticketInstance } : {};

  async function run(step: "prompt" | "import", fn: () => Promise<void>) {
    setBusy(step);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(null);
    }
  }
  /** Mudou o pedido: o texto montado antes não vale mais. */
  const edit = (set: (v: string) => void) => (v: string) => { set(v); setPrompt(""); };

  const build = () => run("prompt", async () => {
    const r = await adminFetch<{ prompt: string }>(connectionId, "claude-prompt", { method: "POST", body: { resource, id, request, ...ticketBody } });
    setPrompt(r.prompt);
  });
  const send = () => run("import", async () => {
    const r = await adminFetch<{ results: ResultLine[] }>(connectionId, "proposals/import", { method: "POST", body: { text: answer, ...ticketBody } });
    setResults(r.results);
    if (r.results.every((x) => x.success)) setAnswer("");
    void qc.invalidateQueries({ queryKey: ["admin", connectionId, "proposals"] });
  });

  return (
    <Modal title={`Pedir ao Claude: ${name}`} wide onClose={onClose} footer={<Button variant="outline" onClick={onClose}>Fechar</Button>}>
      <div className="space-y-5">
        <section aria-label="Montar o pedido" className="space-y-3">
          <h3 className="text-sm font-bold">1. Diga o que você quer</h3>
          <textarea aria-label="O que você quer mudar ou criar" rows={4} className={`${control} py-2`} value={request} onChange={(e) => edit(setRequest)(e.target.value)}
            placeholder={id ? "Ex.: além do que já faz, marcar prioridade alta quando o cliente for VIP" : "Ex.: criar uma regra que envie os tickets de cobrança ao Financeiro"} />
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Ticket relacionado (opcional)</span>
            <input className={control} value={ticket} onChange={(e) => edit(setTicket)(e.target.value)} placeholder="Número ou endereço do ticket" aria-invalid={ticketId === null} />
            <span className="block text-xs text-muted">Inclui o assunto, o histórico (também notas internas) e as suas notas no texto.</span>
          </label>
          {ticketId && (instances?.instances.length ?? 0) > 1 && (
            <label className="block space-y-1 text-sm">
              <span className="font-semibold">O ticket é de qual instância?</span>
              <select className={control} value={ticketInstance} disabled={parseTicketSubdomain(ticket) !== null} onChange={(e) => edit(setChosenInstance)(e.target.value)}>
                {instances!.instances.map((i) => <option key={i.id} value={i.subdomain}>{i.subdomain}</option>)}
              </select>
            </label>
          )}
          {ticketId === null && <p role="alert" className="text-sm text-danger-fg">Não reconheci o número do ticket.</p>}
          {id && <p className="text-xs text-muted">Vai a versão salva na Zendesk, não o que estiver editado e ainda não salvo.</p>}
          <Button disabled={busy !== null || request.trim().length < 3 || ticketId === null} onClick={build}>{busy === "prompt" ? "Montando…" : "Montar texto"}</Button>
        </section>

        {prompt && (
          <section aria-label="Copiar para o Claude" className="space-y-2">
            <h3 className="text-sm font-bold">2. Copie e cole no claude.ai</h3>
            <textarea aria-label="Texto para o Claude" readOnly rows={8} className={`${control} py-2 font-mono !text-xs`} value={prompt} />
            <div className="flex flex-wrap items-center gap-3">
              <CopyButton text={prompt} label="Copiar texto para o Claude" />
              <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-sel-ring underline">
                Abrir o claude.ai <LuExternalLink aria-hidden className="size-3.5" />
              </a>
            </div>
          </section>
        )}

        <section aria-label="Resposta do Claude" className="space-y-2">
          <h3 className="text-sm font-bold">3. Traga a resposta</h3>
          <p className="text-xs text-muted">Com o conector MCP, a proposta aparece sozinha em Propostas do Claude. Sem ele, cole a resposta aqui.</p>
          <textarea aria-label="Resposta colada do Claude" rows={5} className={`${control} py-2 font-mono !text-xs`} value={answer} onChange={(e) => { setAnswer(e.target.value); setResults(null); }} placeholder="Cole a resposta inteira; o app lê o bloco JSON" />
          <Button variant="outline" disabled={busy !== null || !answer.trim()} onClick={send}>{busy === "import" ? "Lendo…" : "Criar proposta"}</Button>
          {results && <ResultSummary results={results} />}
          <p>
            <Link href={`/admin/${connectionId}/proposals`} className="text-sm font-semibold text-sel-ring underline">
              {results?.some((r) => r.success) ? "Revisar em Propostas do Claude" : "Ver Propostas do Claude"}
            </Link>
          </p>
        </section>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">{error}</p>}
      </div>
    </Modal>
  );
}
