export const ACTION_LABELS = {
  CREATE: "Criação",
  UPDATE: "Edição",
  DELETE: "Exclusão",
  REORDER: "Reordenação",
  BULK: "Em lote",
} as const;

export const formatWhen = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
