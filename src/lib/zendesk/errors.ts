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
  ) {
    super(message);
  }
}
