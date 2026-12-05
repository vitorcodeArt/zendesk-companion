/** Destino pós-login permitido: só o /authorize do próprio app (evita open redirect). */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/api/oauth/authorize?") || next.startsWith("//") || next.length > 2000) return null;
  return next;
}
