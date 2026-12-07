/** "Pedir ao Claude": o que pode ser pedido e como a resposta colada é interpretada. Funções puras. */
import { z } from "zod";
import { RESOURCES } from "./resources";

/** Usuários ficam de fora: o prompt levaria dados pessoais para a conversa. */
export const canAskClaude = (resource: string) =>
  resource !== "users" && RESOURCES.some((r) => r.key === resource && r.status === "ready" && !r.readOnly);

/** Aceita "48213", "#48213" ou o endereço do ticket. */
export function parseTicketRef(value: string): string | null {
  const m = value.trim().match(/^#?(\d{1,12})$/) ?? value.match(/\/tickets\/(\d{1,12})(?:\D|$)/);
  return m ? m[1] : null;
}

/** Subdomínio, quando o ticket foi informado pelo endereço. */
export function parseTicketSubdomain(value: string): string | null {
  return /^\s*https?:\/\/([a-z0-9-]+)\.zendesk\.com\//i.exec(value)?.[1]?.toLowerCase() ?? null;
}

const proposal = z.object({
  resource: z.string(),
  action: z.enum(["create", "update", "delete"]),
  id: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^[A-Za-z0-9._-]{1,100}$/)).nullish(),
  payload: z.record(z.string(), z.unknown()).nullish(),
  reason: z.string().trim().min(1).max(1000),
});
export type PastedProposal = z.infer<typeof proposal>;
export const MAX_PASTED = 10;

/** Lê os blocos ```json da resposta (ou o texto inteiro, se for só o JSON). */
export function parsePastedProposals(text: string): { proposals: PastedProposal[]; error: string | null } {
  const fail = (error: string) => ({ proposals: [], error });
  const blocks = [...text.matchAll(/```(?:json)?[ \t]*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const found: PastedProposal[] = [];
  let problem = "";
  for (const block of blocks.length ? blocks : [text]) {
    let value: unknown;
    try {
      value = JSON.parse(block);
    } catch {
      continue;
    }
    for (const item of Array.isArray(value) ? value : [value]) {
      const r = proposal.safeParse(item);
      if (r.success) found.push(r.data);
      else problem = r.error.issues[0] ? `${r.error.issues[0].path.join(".") || "bloco"}: ${r.error.issues[0].message}` : "formato inválido";
    }
  }
  if (!found.length) return fail(problem ? `O JSON não tem o formato esperado (${problem}).` : "Não encontrei um bloco JSON na resposta colada.");
  if (found.length > MAX_PASTED) return fail(`No máximo ${MAX_PASTED} propostas por vez.`);
  return { proposals: found, error: null };
}
