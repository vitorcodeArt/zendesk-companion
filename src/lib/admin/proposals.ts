/**
 * Propostas do Claude: criar uma proposta só LÊ a Zendesk. A escrita acontece apenas em `applyProposal`,
 * chamado pela rota do app depois da confirmação do usuário, e passa pelo mesmo registro de histórico das demais.
 */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { showItem, writablePayload } from "./api";
import { redactSecrets } from "./changes";
import { stableStringify } from "./diff";
import { AdminHttpError, toAdminError } from "./errors";
import { getResource, type ResourceDef } from "./resources";
import { changedPayload, toWriteShape } from "./rules/shape";
import { actionErrors } from "./rules/validate";
import { createResource, deleteResource, readyResource, updateResource, type WriteCtx } from "./write";

type Json = Record<string, unknown>;
export type ProposalAction = "create" | "update" | "delete";
const MAX_PENDING = 50;
const MAX_PAYLOAD = 100_000;

/** Segredos só são digitados por uma pessoa, nunca propostos. */
const FORBIDDEN_KEY = /^(password|authentication|custom_headers|signing_secret|api_token|token|secret)$/i;
function forbiddenKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(forbiddenKeys);
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => (FORBIDDEN_KEY.test(k) ? [k] : forbiddenKeys(v)));
}

function checkSupported(def: ResourceDef, action: ProposalAction) {
  if (def.readOnly || !def.endpoints[action]) throw new AdminHttpError(405, `${def.label} não permite a ação “${action}”.`);
}

const current = async (conn: ZendeskConnection, def: ResourceDef, id: string) => redactSecrets(toWriteShape(def.key, await showItem(conn, def, id)));

const json = (v: unknown) => (v === null || v === undefined ? Prisma.JsonNull : (v as Prisma.InputJsonValue));

export async function createProposal(
  conn: ZendeskConnection,
  userId: string,
  input: { resource: string; action: ProposalAction; id?: string; payload?: Json; reason: string; ticketId?: string; ticketSubdomain?: string },
) {
  const def = readyResource(input.resource);
  checkSupported(def, input.action);
  // o Claude pode mandar a fila no formato de leitura; normaliza antes de juntar com o item atual
  const payload = def.key === "queues" ? toWriteShape(def.key, input.payload ?? {}) : (input.payload ?? {});
  if (JSON.stringify(payload).length > MAX_PAYLOAD) throw new AdminHttpError(413, "Payload grande demais.");
  const secret = forbiddenKeys(payload);
  if (secret.length) throw new AdminHttpError(400, `Propostas não podem conter segredos (${[...new Set(secret)].join(", ")}).`);
  if (input.action !== "create" && !input.id) throw new AdminHttpError(400, "Informe o id do item.");
  if ((await prisma.adminProposal.count({ where: { connectionId: conn.id, status: "PENDING" } })) >= MAX_PENDING) {
    throw new AdminHttpError(429, `Já há ${MAX_PENDING} propostas pendentes. Revise-as no app antes de criar outras.`);
  }

  let before: Json | null = null;
  let after: Json | null = null;
  let send: Json | null = null;
  if (input.action === "create") {
    send = writablePayload(payload);
    if (!Object.keys(send).length) throw new AdminHttpError(400, "O payload está vazio.");
    after = send;
  } else {
    before = await current(conn, def, input.id!);
    if (input.action === "update") {
      after = { ...before, ...writablePayload(payload) };
      send = writablePayload(changedPayload(def.key, before, after));
      if (stableStringify(after) === stableStringify(before)) throw new AdminHttpError(400, "A proposta não muda nada no item atual.");
    }
  }
  // recusa já aqui o que a Zendesk recusaria no Aplicar, para o Claude corrigir na hora
  const [invalid] = after ? actionErrors(def.key, after) : [];
  if (invalid) throw new AdminHttpError(400, invalid);
  return prisma.adminProposal.create({
    data: {
      connectionId: conn.id, userId, resource: def.key, resourceId: input.id && input.action !== "create" ? input.id : null,
      action: input.action.toUpperCase() as "CREATE" | "UPDATE" | "DELETE",
      before: json(before), after: json(after), payload: json(send), reason: input.reason, ticketId: input.ticketId ?? null, ticketSubdomain: input.ticketId ? (input.ticketSubdomain ?? conn.subdomain) : null,
    },
  });
}

export async function loadProposal(conn: ZendeskConnection, id: string) {
  const p = await prisma.adminProposal.findFirst({ where: { id, connectionId: conn.id } });
  if (!p) throw new AdminHttpError(404, "Proposta não encontrada.", "not_found");
  return p;
}

/** O item mudou desde que o Claude o leu? (datas e contadores não contam) */
export function isStale(before: unknown, now: unknown): boolean {
  const clean = (v: unknown) => stableStringify(writablePayload((v ?? {}) as Json));
  return clean(before) !== clean(now);
}

export async function checkStale(conn: ZendeskConnection, p: { resource: string; resourceId: string | null; before: unknown }) {
  if (!p.resourceId) return false;
  const def = getResource(p.resource)!;
  return isStale(p.before, await current(conn, def, p.resourceId));
}

export async function applyProposal(ctx: WriteCtx, id: string) {
  const p = await loadProposal(ctx.conn, id);
  if (p.status !== "PENDING") throw new AdminHttpError(409, "Esta proposta já foi decidida.");
  if (await checkStale(ctx.conn, p)) {
    throw new AdminHttpError(409, "O item mudou na Zendesk depois desta proposta. Rejeite-a e peça uma nova ao Claude.", "stale");
  }
  // reserva atômica: dois cliques não aplicam duas vezes
  const claimed = await prisma.adminProposal.updateMany({ where: { id, status: "PENDING" }, data: { status: "APPLIED", decidedAt: new Date() } });
  if (claimed.count !== 1) throw new AdminHttpError(409, "Esta proposta já foi decidida.");
  try {
    const payload = (p.payload ?? {}) as Json;
    if (p.action === "CREATE") await createResource(ctx, p.resource, payload);
    else if (p.action === "UPDATE") await updateResource(ctx, p.resource, p.resourceId!, payload);
    else await deleteResource(ctx, p.resource, p.resourceId!);
  } catch (err) {
    await prisma.adminProposal.update({ where: { id }, data: { status: "FAILED", error: toAdminError(err).message.slice(0, 500) } });
    throw err;
  }
}

export async function rejectProposal(conn: ZendeskConnection, id: string) {
  const r = await prisma.adminProposal.updateMany({ where: { id, connectionId: conn.id, status: "PENDING" }, data: { status: "REJECTED", decidedAt: new Date() } });
  if (r.count !== 1) throw new AdminHttpError(409, "Esta proposta já foi decidida.");
}
