/**
 * Segredos de webhooks nunca saem do servidor: o que vem da Zendesk é mascarado antes de chegar à tela, ao histórico,
 * ao backup ou ao Claude; e o que volta mascarado numa escrita é descartado (a Zendesk mantém o valor atual).
 */
type Json = Record<string, unknown>;
export const MASK = "[redacted]";
const URL_MASK = "REDACTED";
const SECRET_PARAM = /(token|secret|key|pass|auth|sig|credential)/i;

const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export function maskUrl(value: string): string {
  try {
    const u = new URL(value);
    const params = [...u.searchParams.keys()].filter((k) => SECRET_PARAM.test(k));
    if (!u.username && !u.password && !params.length) return value;
    if (u.username || u.password) {
      u.username = URL_MASK;
      u.password = "";
    }
    for (const k of params) u.searchParams.set(k, URL_MASK);
    return u.toString();
  } catch {
    return value;
  }
}

export function maskWebhook(item: Json): Json {
  const out: Json = { ...item };
  delete out.signing_secret;
  if (isObj(out.authentication)) out.authentication = { type: out.authentication.type, add_position: out.authentication.add_position, data: MASK };
  if (isObj(out.custom_headers)) out.custom_headers = Object.fromEntries(Object.keys(out.custom_headers).map((k) => [k, MASK]));
  if (typeof out.endpoint === "string") out.endpoint = maskUrl(out.endpoint);
  return out;
}

/** Tira do corpo tudo que ainda está mascarado. */
export function unmaskPayload(payload: Json): Json {
  const out: Json = { ...payload };
  if (isObj(out.authentication) && JSON.stringify(out.authentication).includes(MASK)) delete out.authentication;
  if (isObj(out.custom_headers)) {
    out.custom_headers = Object.fromEntries(Object.entries(out.custom_headers).filter(([, v]) => v !== MASK));
    if (!Object.keys(out.custom_headers as Json).length) delete out.custom_headers;
  }
  if (typeof out.endpoint === "string" && out.endpoint.includes(URL_MASK)) delete out.endpoint;
  return out;
}

export const maskItem = (resource: string, item: Json): Json => (resource === "webhooks" ? maskWebhook(item) : item);
