/** Remove credenciais de qualquer texto antes de logar/propagar. */
export function sanitize(input: unknown, secrets: string[] = []): string {
  let text = input instanceof Error ? input.message : String(input);
  for (const s of secrets) {
    if (s) text = text.split(s).join("[redacted]");
  }
  return text
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]")
    .replace(/[^\s/]+\/token:[^\s"']+/g, "[redacted]")
    .replace(/("?(?:access_token|refresh_token|client_secret|api_token)"?\s*[:=]\s*"?)[^"&\s,}]+/gi, "$1[redacted]");
}

export function logError(context: string, err: unknown, secrets: string[] = []) {
  console.error(`[zendesk] ${context}: ${sanitize(err, secrets)}`);
}
