import { READONLY_KEYS } from "./resources";

/** Remove campos somente leitura antes de reenviar um objeto à Zendesk. */
export function writablePayload(item: Record<string, unknown>, extraOmit: string[] = []): Record<string, unknown> {
  const omit = new Set([...READONLY_KEYS, ...extraOmit]);
  return Object.fromEntries(Object.entries(item).filter(([k]) => !omit.has(k)));
}
