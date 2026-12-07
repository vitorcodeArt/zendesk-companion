import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

/** Erro HTTP "esperado" da área admin (vira resposta JSON com este status). */
export class AdminHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = "error",
  ) {
    super(message);
  }
}

/** Extrai uma frase útil do corpo de erro da Zendesk ({error, description, details}). */
export function zendeskErrorText(detail: string | undefined): string {
  if (!detail) return "";
  try {
    const j = JSON.parse(detail) as Record<string, unknown>;
    const parts: string[] = [];
    const take = (v: unknown) => typeof v === "string" && v && parts.push(v);
    // com `details`, os códigos genéricos ("RecordInvalid · Record validation errors") só atrapalham
    if (!j.details) {
      take(typeof j.error === "string" ? j.error : (j.error as { message?: string } | undefined)?.message);
      take(j.description);
    }
    if (Array.isArray(j.errors)) for (const e of j.errors.slice(0, 3)) take((e as { detail?: string; title?: string }).detail ?? (e as { title?: string }).title);
    if (j.details && typeof j.details === "object") {
      for (const [k, v] of Object.entries(j.details).slice(0, 3)) {
        const msgs = Array.isArray(v) ? v.map((x) => (x as { description?: string }).description ?? String(x)).join("; ") : String(v);
        parts.push(k === "base" ? msgs : `${k}: ${msgs}`);
      }
    }
    return parts.join(" · ").slice(0, 500);
  } catch {
    return "";
  }
}

/** Converte qualquer erro em {status, message, code}. Erros desconhecidos viram 500 genérico (sem vazar detalhes). */
export function toAdminError(err: unknown): { status: number; message: string; code: string } {
  if (err instanceof AdminHttpError) return { status: err.status, message: err.message, code: err.code };
  if (err instanceof ZendeskAuthError) return { status: 409, message: "Credenciais da Zendesk inválidas ou expiradas. Reconecte a instância.", code: "needs_reconnect" };
  if (err instanceof ZendeskApiError) {
    const why = zendeskErrorText(err.detail);
    if (err.status === 403) return { status: 403, message: `A Zendesk recusou: sem permissão para esta operação (verifique o plano da conta, o escopo OAuth “write” ou o papel do usuário).${why ? ` Motivo: ${why}` : ""}`, code: "zendesk_forbidden" };
    if (err.status === 404) return { status: 404, message: "Item não encontrado na Zendesk.", code: "not_found" };
    if (err.status === 422 || err.status === 400) return { status: 422, message: `A Zendesk recusou os dados${why ? `: ${why}` : "."}`, code: "zendesk_invalid" };
    return { status: 502, message: `A Zendesk respondeu com erro ${err.status}${why ? `: ${why}` : "."}`, code: "zendesk_error" };
  }
  return { status: 500, message: "Erro interno. Tente novamente.", code: "internal" };
}
