"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LuBuilding2, LuExternalLink } from "react-icons/lu";
import { AdminProvider } from "@/components/admin/admin-context";
import { AskClaude } from "@/components/admin/ask-claude";
import { control } from "@/components/admin/controls";
import { itemTitle, useResourceList } from "@/components/admin/use-admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getResource } from "@/lib/admin/resources";
import type { NormalizedTicket } from "@/lib/dashboard/types";
import { linkOrganization, setWorkConnection, unlinkOrganization, type LinkResult } from "@/lib/links/actions";
import type { InstanceSummary } from "@/lib/links/server";
import type { ClientLinkResponse } from "@/lib/links/types";

const SEARCHABLE = ["triggers", "automations", "macros", "views", "ticket-fields", "ticket-forms"];
const MAX_RESULTS = 8;
const STATUS = { PENDING: ["Pendente", "warning"], APPLIED: ["Aplicada", "success"], REJECTED: ["Rejeitada", "info"], FAILED: ["Falhou", "danger"] } as const;
const ACTION: Record<string, string> = { CREATE: "Criar", UPDATE: "Alterar", DELETE: "Excluir" };
const link = "font-semibold text-sel-ring underline";

/** Cliente do ticket: qual instância é a dele e o que dá para fazer nela a partir daqui. */
export function ClientSection({ ticket, connectionId, data }: { ticket: NormalizedTicket; connectionId: string; data: ClientLinkResponse }) {
  const qc = useQueryClient();
  const [choice, setChoice] = useState("");
  const act = useMutation({
    mutationFn: (fn: () => Promise<LinkResult>) => fn(),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["client-link"] }),
      qc.invalidateQueries({ queryKey: ["instances"] }),
    ]),
  });
  const error = act.data && !act.data.ok ? act.data.error : act.isError ? "Falha de rede." : null;
  const currentInstance = /^https:\/\/([a-z0-9-]+)\./i.exec(ticket.url)?.[1] ?? "";
  const target = data.instances.find((i) => i.id === data.link?.targetConnectionId) ?? null;

  // com uma só instância não há o que vincular
  if (data.instances.length === 0) return null;
  const proposals = data.proposals.length > 0 && <TicketProposals proposals={data.proposals} />;
  if (data.workConnectionId && data.workConnectionId !== connectionId) return proposals || null;

  return (
    <section aria-label="Cliente do ticket" className="space-y-3 rounded-lg border border-line p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-text">
        <LuBuilding2 aria-hidden className="size-4" /> Cliente
      </h3>

      {!data.workConnectionId ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Marque a instância onde você atende os clientes para ligar cada organização à instância dela.
          </p>
          <Button size="sm" variant="outline" className="h-auto max-w-full py-2 whitespace-normal" disabled={act.isPending} onClick={() => act.mutate(() => setWorkConnection(connectionId))}>
            Usar {currentInstance} como instância de trabalho
          </Button>
        </div>
      ) : ticket.organizationId == null ? (
        <p className="text-xs text-muted">Este ticket não tem organização, então não há cliente para vincular.</p>
      ) : !data.link || !target ? (
        <div className="space-y-2">
          <label className="block space-y-1 text-sm">
            <span className="text-xs text-muted">Instância de {ticket.organizationName ?? "esta organização"}</span>
            <select className={control} value={choice || data.suggestedId || ""} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Escolha a instância</option>
              {data.instances.map((i) => <option key={i.id} value={i.id}>{i.subdomain}</option>)}
            </select>
          </label>
          {!choice && data.suggestedId && <p className="text-xs text-muted">Sugerida pelo nome. Confira antes de vincular.</p>}
          <Button
            size="sm" disabled={act.isPending || !(choice || data.suggestedId)}
            onClick={() => act.mutate(() => linkOrganization({
              sourceConnectionId: connectionId, organizationId: String(ticket.organizationId),
              organizationName: ticket.organizationName ?? `Organização ${ticket.organizationId}`,
              targetConnectionId: choice || data.suggestedId!,
            }))}
          >
            Vincular
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 break-all">
              {ticket.organizationName} → <strong>{target.subdomain}</strong>
            </span>
            <button type="button" className={`${link} min-h-9 text-xs`} disabled={act.isPending} onClick={() => act.mutate(() => unlinkOrganization(data.link!.id))}>
              Desvincular
            </button>
          </div>
          {!target.adminReady || target.needsReconnect ? (
            <p className="text-xs text-warning-fg">
              {target.needsReconnect ? `Reconecte ${target.subdomain}` : `Para ver e alterar a configuração, conecte ${target.subdomain} como administração com um usuário admin`}{" "}
              em <Link href="/settings" className={link}>Configurações</Link>.
            </p>
          ) : (
            <ClientConfig key={target.id} target={target} ticket={{ id: String(ticket.id), instance: currentInstance }} />
          )}
        </>
      )}

      {proposals}
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
    </section>
  );
}

/** Busca na configuração do cliente e pede mudanças já com o ticket anexado. */
function ClientConfig({ target, ticket }: { target: InstanceSummary; ticket: { id: string; instance: string } }) {
  const [resource, setResource] = useState(SEARCHABLE[0]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const def = getResource(resource)!;
  const list = useResourceList(target.id, resource, open);
  const q = query.trim().toLowerCase();
  const found = (list.data?.items ?? []).filter((i) => itemTitle(i, def.titleKey, def.idKey).toLowerCase().includes(q));

  return (
    <AdminProvider value={{ connectionId: target.id, subdomain: target.subdomain, readOnly: target.readOnly, zendeskUserId: null }}>
      <div className="space-y-2">
        <div className="space-y-2">
          <select aria-label="Tipo de configuração" className={control} value={resource} onChange={(e) => { setResource(e.target.value); setQuery(""); }}>
            {SEARCHABLE.map((key) => <option key={key} value={key}>{getResource(key)!.label}</option>)}
          </select>
          <input
            type="search" aria-label="Buscar na configuração do cliente" className={control} placeholder="Buscar pelo nome"
            value={query} onFocus={() => setOpen(true)} onChange={(e) => { setOpen(true); setQuery(e.target.value); }}
          />
        </div>
        {open && (list.isPending ? (
          <p role="status" className="text-xs text-muted">Carregando de {target.subdomain}…</p>
        ) : list.isError ? (
          <p role="alert" className="text-xs text-danger-fg">{list.error.message}</p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {found.slice(0, MAX_RESULTS).map((item) => {
                const title = itemTitle(item, def.titleKey, def.idKey);
                const id = String(item[def.idKey]);
                return (
                  <li key={id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 text-sm break-words">
                      {title}{item.active === false && <span className="text-xs text-muted"> (inativo)</span>}
                    </span>
                    <AskClaude resource={resource} id={id} name={title} ticket={ticket} label="Pedir" />
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted">
              {found.length === 0 ? "Nada encontrado." : found.length > MAX_RESULTS ? `Mostrando ${MAX_RESULTS} de ${found.length}. Refine a busca.` : ""}
            </p>
          </>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <AskClaude resource={resource} name={`novo em ${def.label}`} ticket={ticket} label="Pedir algo novo" />
          <Link href={`/admin/${target.id}/${resource}`} className={`${link} inline-flex min-h-9 items-center gap-1 text-xs`}>
            Abrir {def.label} <LuExternalLink aria-hidden className="size-3" />
          </Link>
          <Link href={`/admin/${target.id}/messaging`} className={`${link} inline-flex min-h-9 items-center gap-1 text-xs`}>
            Mensageria <LuExternalLink aria-hidden className="size-3" />
          </Link>
        </div>
      </div>
    </AdminProvider>
  );
}

function TicketProposals({ proposals }: { proposals: ClientLinkResponse["proposals"] }) {
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold text-muted">Propostas deste ticket</h4>
      <ul className="space-y-1.5">
        {proposals.map((p) => (
          <li key={p.id} className="text-sm">
            <Link href={`/admin/${p.connectionId}/proposals`} className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge>
              <span className={link}>{ACTION[p.action] ?? p.action} · {p.resourceLabel}</span>
              <span className="text-xs text-muted">{p.subdomain}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
