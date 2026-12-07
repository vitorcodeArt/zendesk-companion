"use client";

/** Ferramentas em lote: tags a partir de uma busca de tickets e criação de usuários por CSV. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuSearch, LuUpload } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { parseUserCsv, type ImportRow } from "@/lib/admin/user-import";
import { useAdmin } from "./admin-context";
import { ConfirmChangeDialog, type ConfirmRequest } from "./confirm-change-dialog";
import { control } from "./controls";
import { JobProgress, ResultSummary, type ResultLine } from "./job-progress";
import { Modal } from "./overlay";
import { adminFetch } from "./use-admin";

type Preview = { total: number; ids: string[]; sample: { id: number; subject?: string; status?: string; tags?: string[] }[] };

export function TagTool({ onChanged }: { onChanged: () => void }) {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [op, setOp] = useState<"add" | "remove">("add");
  const [tagText, setTagText] = useState("");
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [jobs, setJobs] = useState<string[] | null>(null);
  const preview = useQuery({
    queryKey: ["admin-tag-preview", connectionId, query],
    enabled: query !== "",
    queryFn: () => adminFetch<Preview>(connectionId, `tickets/search?query=${encodeURIComponent(query)}`),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const tags = [...new Set(tagText.split(/[\s,]+/).filter(Boolean))];
  const found = preview.data;
  const stale = text.trim() !== query;

  function review() {
    if (!found) return;
    const verb = op === "add" ? "Adicionar" : "Remover";
    setConfirm({
      title: `${verb} tags em ${found.ids.length} tickets`,
      before: { busca: query, tickets: found.ids.length },
      after: { busca: query, tickets: found.ids.length, [op === "add" ? "adicionar" : "remover"]: tags },
      confirmLabel: verb,
      destructive: op === "remove",
      warning: "Operações em lote não podem ser desfeitas pelo Histórico. Tickets fechados não aceitam alteração e aparecem como falha.",
      run: async () => {
        const r = await adminFetch<{ jobs: string[] }>(connectionId, "tickets/tags", { method: "POST", body: { op, tags, ids: found.ids, query } });
        setJobs(r.jobs);
      },
    });
  }

  return (
    <section aria-label="Tags em lote" className="space-y-3 rounded-xl border border-line p-4">
      <h2 className="text-base font-bold">Adicionar ou remover tags em lote</h2>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim() === query) void preview.refetch(); else setQuery(text.trim()); }}>
        <input aria-label="Busca de tickets" placeholder="Ex.: status:open tags:vip created>2026-01-01" className={`${control} min-w-0 flex-1`} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" disabled={!text.trim()}><LuSearch aria-hidden className="size-4" /> Ver tickets</Button>
      </form>
      {preview.isFetching && <p role="status" className="text-sm text-muted">Buscando…</p>}
      {preview.isError && <p role="alert" className="text-sm text-danger-fg">{preview.error.message}</p>}
      {found && !preview.isFetching && (
        <div className="space-y-2">
          <p role="status" className="text-sm"><b>{found.total}</b> tickets encontrados{found.total > found.ids.length ? `; só os primeiros ${found.ids.length} serão alterados (limite da busca)` : ""}.</p>
          <ul className="divide-y divide-line rounded-lg border border-line text-xs" aria-label="Amostra dos tickets">
            {found.sample.map((t) => (
              <li key={t.id} className="px-3 py-1.5"><b>#{t.id}</b> {t.subject ?? "(sem assunto)"} <span className="text-muted">· {t.status}{t.tags?.length ? ` · ${t.tags.join(", ")}` : ""}</span></li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Operação" className={`${control} !w-36`} value={op} onChange={(e) => setOp(e.target.value as "add" | "remove")}>
              <option value="add">Adicionar</option>
              <option value="remove">Remover</option>
            </select>
            <input aria-label="Tags" placeholder="tags separadas por espaço" className={`${control} min-w-0 flex-1`} value={tagText} onChange={(e) => setTagText(e.target.value)} />
            <Button onClick={review} disabled={readOnly || stale || !found.ids.length || !tags.length}>Revisar</Button>
          </div>
          {readOnly && <p className="text-xs text-muted">Esta instância está em modo somente leitura.</p>}
        </div>
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
      {jobs && <JobProgress connectionId={connectionId} jobIds={jobs} itemName="Ticket" onFinished={onChanged} onClose={() => setJobs(null)} />}
    </section>
  );
}

type Import = { jobs: string[]; results: { email: string; success: boolean; status: string }[] };

export function UserImport({ onChanged }: { onChanged: () => void }) {
  const { connectionId, subdomain, readOnly } = useAdmin();
  const [open, setOpen] = useState(false);
  const [parsed, setParsed] = useState<{ rows: ImportRow[]; error: string | null } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [jobs, setJobs] = useState<{ ids: string[]; labels: string[] } | null>(null);
  const [results, setResults] = useState<ResultLine[] | null>(null);
  const valid = parsed?.rows.filter((r) => !r.errors.length).map((r) => r.user) ?? [];
  const invalid = (parsed?.rows.length ?? 0) - valid.length;

  function review() {
    setConfirm({
      title: `Criar ${valid.length} usuários`,
      before: null,
      after: valid,
      confirmLabel: "Criar usuários",
      warning: `Operações em lote não podem ser desfeitas pelo Histórico. A Zendesk pode enviar e-mail de boas-vindas aos novos usuários.${invalid ? ` ${invalid} linha(s) com erro serão ignoradas.` : ""}`,
      run: async () => {
        const r = await adminFetch<Import>(connectionId, "users/import", { method: "POST", body: { users: valid } });
        setOpen(false);
        setParsed(null);
        if (r.jobs.length) setJobs({ ids: r.jobs, labels: valid.map((u) => u.email) });
        else {
          setResults(r.results.map((x) => ({ label: x.email, success: x.success, status: x.status })));
          onChanged();
        }
      },
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" disabled={readOnly} onClick={() => setOpen(true)}><LuUpload aria-hidden className="size-4" /> Importar CSV</Button>
      {open && (
        <Modal
          title="Criar usuários a partir de CSV" wide onClose={() => { setOpen(false); setParsed(null); }}
          footer={<Button onClick={review} disabled={!valid.length}>Revisar {valid.length || ""} usuários</Button>}
        >
          <div className="space-y-3">
            <p className="text-sm text-muted">Colunas: <code>nome</code>, <code>email</code> e, opcionais, <code>papel</code> (end-user, agent, admin), <code>organization_id</code>, <code>external_id</code>, <code>tags</code>. Senhas não são aceitas.</p>
            <input
              type="file" accept=".csv,text/csv" aria-label="Arquivo CSV de usuários" className="text-sm"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) setParsed(parseUserCsv(await f.text())); }}
            />
            {parsed?.error && <p role="alert" className="text-sm text-danger-fg">{parsed.error}</p>}
            {parsed && !parsed.error && (
              <>
                <p role="status" className="text-sm"><b>{valid.length}</b> linhas válidas, <b>{invalid}</b> com erro.</p>
                <div className="relative max-h-72 overflow-auto rounded-lg border border-line">
                  <table className="w-full min-w-[32rem] text-left text-xs">
                    <caption className="sr-only">Prévia dos usuários</caption>
                    <thead className="bg-surface-2 text-muted"><tr>{["Linha", "Nome", "E-mail", "Papel", "Situação"].map((h) => <th key={h} scope="col" className="px-3 py-1.5">{h}</th>)}</tr></thead>
                    <tbody>
                      {parsed.rows.map((r) => (
                        <tr key={r.line} className="border-t border-line">
                          <td className="px-3 py-1">{r.line}</td><td className="px-3 py-1">{r.user.name}</td><td className="px-3 py-1 break-all">{r.user.email}</td><td className="px-3 py-1">{r.user.role}</td>
                          <td className={`px-3 py-1 ${r.errors.length ? "text-danger-fg" : "text-success-fg"}`}>{r.errors.join(", ") || "ok"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
      {confirm && <ConfirmChangeDialog request={confirm} subdomain={subdomain} onClose={() => setConfirm(null)} />}
      {jobs && <JobProgress connectionId={connectionId} jobIds={jobs.ids} labels={jobs.labels} onFinished={onChanged} onClose={() => setJobs(null)} />}
      {results && (
        <Modal title="Resultado da importação" onClose={() => setResults(null)} footer={<Button onClick={() => setResults(null)}>Concluir</Button>}>
          <ResultSummary results={results} />
        </Modal>
      )}
    </>
  );
}
