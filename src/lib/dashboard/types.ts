/** Contrato de GET /api/dashboard (compartilhado entre servidor e client). */

export type Priority = "urgent" | "high" | "normal" | "low" | null;

export type NormalizedTicket = {
  /** `${connectionId}:${ticketId}` — usado em ?t= */
  key: string;
  id: number;
  subject: string;
  /** Categoria padrão da Zendesk: new | open | pending | hold */
  status: string;
  /** Chave do filtro: a categoria padrão ou `cs:<id>` de um status personalizado. */
  statusKey: string;
  /** Rótulo exibido (status personalizado, se houver). */
  statusLabel: string;
  priority: Priority;
  requesterName: string;
  requesterEmail: string | null;
  organizationId: number | null;
  brandId: number | null;
  /** Canal de origem na Zendesk (via.channel): email, web, whatsapp, native_messaging… */
  channel: string | null;
  organizationName: string | null;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  /** Menor breach_at entre as métricas de SLA ativas (ISO) ou null. */
  slaBreachAt: string | null;
  /** Há métrica de SLA e todas as não cumpridas estão pausadas. */
  slaPaused: boolean;
  url: string;
};

export type ConnectionSummary = {
  id: string;
  subdomain: string;
  authType: "OAUTH" | "API_TOKEN";
  needsReconnect: boolean;
  /** Conexão de administração com papel admin: mostra o link "Administração". */
  isAdmin?: boolean;
};

export type ViewSummary = { id: string; zendeskViewId: string; title: string; isDefault: boolean };

export type AdherenceRulesDTO = { warnDays: number; criticalDays: number; businessDays: boolean };

export type DashboardResponse = {
  status: "ok" | "needs_reconnect" | "no_connection" | "no_views";
  connections: ConnectionSummary[];
  connection: ConnectionSummary | null;
  views: ViewSummary[];
  view: ViewSummary | null;
  tickets: NormalizedTicket[];
  /** Rascunhos pendentes por ticket (id Zendesk → quantidade). */
  draftCounts: Record<string, number>;
  rules: AdherenceRulesDTO;
  fetchedAt: string;
};

export type SlaMetric = { metric: string; stage: string; breachAt: string | null };

export type TicketComment = {
  id: number;
  authorName: string;
  authorRole: "requester" | "agent" | "other";
  isPublic: boolean;
  createdAt: string;
  body: string;
};

export type NoteKind = "NOTE" | "SOLUTION" | "STEP";
export type DraftDTO = { id: string; body: string; source: string; createdAt: string };
export type NoteDTO = { id: string; kind: NoteKind; body: string; createdAt: string; updatedAt: string };

/** Contrato de GET /api/tickets/[connectionId]/[ticketId]. */
export type TicketDetailResponse = {
  ticket: NormalizedTicket;
  slaMetrics: SlaMetric[];
  /** Últimos 10, do mais antigo para o mais recente. */
  comments: TicketComment[];
  lastPublicAgentReplyAt: string | null;
  lastRequesterCommentAt: string | null;
  lastRequesterComment: { body: string; createdAt: string } | null;
  notes: NoteDTO[];
  /** Rascunhos PENDING criados pelo Claude via MCP, do mais recente para o mais antigo. */
  drafts: DraftDTO[];
  fetchedAt: string;
};
