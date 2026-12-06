export class ZendeskAuthError extends Error {
  readonly name = "ZendeskAuthError";
  constructor(
    public readonly connectionId: string,
    message = "Credenciais da Zendesk inválidas ou expiradas. Reconecte a instância.",
  ) {
    super(message);
  }
}

export class ZendeskApiError extends Error {
  readonly name = "ZendeskApiError";
  constructor(
    public readonly status: number,
    message: string,
    /** Corpo do erro da Zendesk (truncado), útil na área admin para mostrar o motivo da recusa. Nunca contém credenciais. */
    public readonly detail?: string,
  ) {
    super(message);
  }
}
