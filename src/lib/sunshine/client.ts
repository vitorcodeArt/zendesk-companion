/**
 * Sunshine Conversations, SOMENTE LEITURA: este é o único ponto que chama a API e só faz GET.
 * A chave nunca sai do servidor e nunca é registrada em log.
 */
export type SunshineAuth = { subdomain: string; appId: string; keyId: string; secret: string };

export class SunshineError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MESSAGES: Record<number, string> = {
  401: "A Sunshine recusou a chave. Confira o Key ID e o Secret.",
  403: "A chave não tem acesso a este app. Use uma chave da Conversations API do app informado.",
  404: "Não encontrado na Sunshine. Confira o app ID e o identificador buscado.",
  429: "Limite de requisições da Sunshine atingido. Aguarde um instante.",
};

/** Identificadores vão no caminho da URL: nada de barras, "..", espaços ou consultas. */
export const isSafeId = (value: string) => /^(?!\.+$)[^\s/\\?#%]{1,128}$/.test(value);

export function segment(value: string): string {
  if (!isSafeId(value)) throw new SunshineError(400, "Identificador inválido.");
  return encodeURIComponent(value);
}

export async function sunshineGet<T>(auth: SunshineAuth, path = "", query: Record<string, string> = {}): Promise<T> {
  if (!/^[a-z0-9-]{1,63}$/i.test(auth.subdomain)) throw new SunshineError(400, "Subdomínio inválido.");
  const url = new URL(`https://${auth.subdomain}.zendesk.com/sc/v2/apps/${segment(auth.appId)}${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Basic ${Buffer.from(`${auth.keyId}:${auth.secret}`).toString("base64")}` },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new SunshineError(502, "Não foi possível acessar a Sunshine Conversations.");
  }
  if (!res.ok) throw new SunshineError(res.status, MESSAGES[res.status] ?? `A Sunshine respondeu com erro ${res.status}.`);
  return (await res.json()) as T;
}
