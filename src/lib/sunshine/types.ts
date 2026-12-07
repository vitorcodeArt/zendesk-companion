export type Channel = { id: string; type: string; name: string | null; status: string | null; phoneNumber: string | null };
export type Webhook = { id: string; target: string; triggers: string[]; version: string | null };
export type Responder = { id: string; name: string | null; type: string | null; isDefault: boolean; next: string | null };
export type Conversation = {
  id: string; type: string | null; name: string | null; isDefault: boolean;
  createdAt: string | null; lastUpdatedAt: string | null; activeResponder: string | null; pendingResponder: string | null;
};
export type ChatMessage = {
  id: string; at: string | null; fromUser: boolean; author: string | null; channel: string | null; type: string;
  text: string | null; mediaUrl: string | null;
};
export type MessagingUser = {
  id: string; externalId: string | null; name: string | null; email: string | null; locale: string | null;
  authenticated: boolean; signedUpAt: string | null;
};
export type MessagingClient = {
  type: string; status: string | null; externalId: string | null; name: string | null; lastSeen: string | null;
  info: Record<string, string>;
};

export type Overview = {
  appName: string | null;
  channels: Channel[];
  switchboard: { enabled: boolean; responders: Responder[] } | null;
  webhooks: (Webhook & { channel: string })[];
  /** Partes que não puderam ser lidas. */
  warnings: string[];
};
export type ConversationDetail = { conversation: Conversation; participants: { userId: string | null; externalId: string | null }[]; messages: ChatMessage[]; hasOlder: boolean };
export type UserDetail = { user: MessagingUser; clients: MessagingClient[]; conversations: Conversation[] };
