/** Dados da visão "em blocos" de uma mudança em regra. Funções puras. */
import { stableStringify } from "../diff";
import type { Row } from "./model";

export type BlockStatus = "same" | "added" | "removed";
export type Block = { row: Row; status: BlockStatus };

/**
 * Linhas na ordem proposta, marcando as novas; as que saem vão para o fim.
 * Na criação/exclusão (um dos lados inexistente) nada é marcado: não há com o que comparar.
 */
export function diffRows(before: Row[] | null, after: Row[] | null): Block[] {
  if (!before || !after) return (after ?? before ?? []).map((row) => ({ row, status: "same" }));
  const left = before.map((row) => ({ row, key: stableStringify(row), used: false }));
  const out: Block[] = after.map((row) => {
    const key = stableStringify(row);
    const match = left.find((l) => !l.used && l.key === key);
    if (match) match.used = true;
    return { row, status: match ? "same" : "added" };
  });
  return [...out, ...left.filter((l) => !l.used).map((l) => ({ row: l.row, status: "removed" as const }))];
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };
const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (m) => ENTITIES[m])
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Texto inteiro da mensagem que a ação envia (comentário, e-mail, webhook), ou null. */
export function actionMessage(row: Row): string | null {
  const field = String(row.field ?? "");
  if (!field.startsWith("comment_value") && !field.startsWith("notification_") && field !== "reply_public") return null;
  const raw = Array.isArray(row.value) ? row.value.at(-1) : row.value;
  if (typeof raw !== "string" || !raw.trim()) return null;
  return field === "notification_webhook" ? raw : htmlToText(raw) || null;
}

/** Chaves que a Zendesk gera sozinha: não interessam a quem revisa. */
const NOISE = new Set(["id", "url", "created_at", "updated_at", "raw_title", "raw_description", "default"]);
const SHOWN = new Set(["title", "name", "description", "active", "category_id", "position", "conditions", "filter", "all", "any", "actions", "definition", "priority", "primary_groups_id", "secondary_groups_id"]);
const empty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** Campos que os blocos não desenham mas que existem (ou mudam): o JSON mostra. */
export function hiddenKeys(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys]
    .filter((k) => !NOISE.has(k) && !SHOWN.has(k))
    .filter((k) => (before && after ? stableStringify(before[k]) !== stableStringify(after[k]) : !empty((after ?? before)![k])))
    .sort();
}
