/** Criação de usuários em lote a partir de CSV, com validação por linha. Funções puras. */
import { decodeCell, parseCsv } from "./csv";

export type ImportUser = {
  name: string;
  email: string;
  role: "end-user" | "agent" | "admin";
  organization_id?: number;
  external_id?: string;
  tags?: string[];
};
export type ImportRow = { line: number; user: ImportUser; errors: string[] };
export const MAX_IMPORT = 500;

const HEADERS: Record<string, keyof ImportUser> = {
  name: "name", nome: "name", email: "email", "e-mail": "email", role: "role", papel: "role",
  organization_id: "organization_id", external_id: "external_id", tags: "tags",
};

export function parseUserCsv(text: string): { rows: ImportRow[]; error: string | null } {
  const [header, ...data] = parseCsv(text);
  const fail = (error: string) => ({ rows: [], error });
  if (!header) return fail("Arquivo vazio.");
  const cols = header.map((h) => h.trim().toLowerCase());
  // senhas nunca são aceitas nem exibidas
  if (cols.some((c) => /senha|password/.test(c))) return fail("Remova a coluna de senha: o app não define nem altera senhas.");
  const keys = cols.map((c) => HEADERS[c]);
  if (!keys.includes("name") || !keys.includes("email")) return fail("O cabeçalho precisa ter as colunas nome e email.");
  if (data.length > MAX_IMPORT) return fail(`No máximo ${MAX_IMPORT} usuários por vez.`);
  const seen = new Set<string>();
  const rows = data.map((cells, i): ImportRow => {
    const raw: Partial<Record<keyof ImportUser, string>> = {};
    keys.forEach((k, j) => {
      if (k) raw[k] = decodeCell((cells[j] ?? "").trim());
    });
    const errors: string[] = [];
    const email = (raw.email ?? "").toLowerCase();
    const role = (raw.role || "end-user") as ImportUser["role"];
    if (!raw.name) errors.push("nome vazio");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("e-mail inválido");
    else if (seen.has(email)) errors.push("e-mail repetido no arquivo");
    seen.add(email);
    if (!["end-user", "agent", "admin"].includes(role)) errors.push("papel deve ser end-user, agent ou admin");
    if (raw.organization_id && !/^\d+$/.test(raw.organization_id)) errors.push("organization_id deve ser numérico");
    const user: ImportUser = { name: raw.name ?? "", email, role };
    if (raw.organization_id) user.organization_id = Number(raw.organization_id);
    if (raw.external_id) user.external_id = raw.external_id;
    if (raw.tags) user.tags = raw.tags.split(/[\s|]+/).filter(Boolean);
    return { line: i + 2, user, errors };
  });
  return rows.length ? { rows, error: null } : fail("Nenhuma linha de usuário no arquivo.");
}
