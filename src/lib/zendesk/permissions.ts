/** Funcionalidades de admin (etapa 4) devem checar isto e ficar desabilitadas na UI. */
export function isZendeskAdmin(conn: { zendeskRole: string | null }): boolean {
  return conn.zendeskRole === "admin";
}
