import type { InstanceSummary } from "./server";

/** Contrato de GET /api/client-link. */
export type ClientLinkResponse = {
  workConnectionId: string | null;
  /** Instâncias que podem ser a do cliente (todas menos a do ticket). */
  instances: InstanceSummary[];
  link: { id: string; targetConnectionId: string } | null;
  suggestedId: string | null;
  /** Propostas de configuração que nasceram deste ticket. */
  proposals: {
    id: string;
    action: "CREATE" | "UPDATE" | "DELETE" | "TEST" | string;
    status: "PENDING" | "APPLIED" | "REJECTED" | "FAILED";
    reason: string;
    resourceLabel: string;
    connectionId: string;
    subdomain: string;
  }[];
};
