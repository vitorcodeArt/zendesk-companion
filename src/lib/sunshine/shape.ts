/**
 * O que sai do servidor. É uma lista FECHADA de campos: integrações trazem tokens (ex.: WhatsApp) e webhooks trazem
 * o segredo de assinatura, então nada é repassado por inteiro.
 */
import { maskUrl } from "@/lib/admin/mask";
import type { Channel, ChatMessage, Conversation, MessagingClient, MessagingUser, Webhook } from "./types";

type Json = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null);
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const https = (v: unknown) => (typeof v === "string" && v.startsWith("https://") ? v : null);

export const channel = (i: Json): Channel => ({
  id: str(i.id) ?? "", type: str(i.type) ?? "desconhecido", name: str(i.displayName), status: str(i.status), phoneNumber: str(i.phoneNumber),
});

export const webhook = (w: Json): Webhook => ({
  id: str(w.id) ?? "",
  target: maskUrl(str(w.target) ?? ""),
  triggers: Array.isArray(w.triggers) ? w.triggers.filter((t): t is string => typeof t === "string") : [],
  version: str(w.version),
});

export const conversation = (c: Json): Conversation => ({
  id: str(c.id) ?? "",
  type: str(c.type),
  name: str(c.displayName),
  isDefault: c.isDefault === true,
  createdAt: str(c.createdAt),
  lastUpdatedAt: str(c.lastUpdatedAt),
  /** quem está com a conversa no switchboard (bot, agente…) */
  activeResponder: str(obj(c.activeSwitchboardIntegration).name),
  pendingResponder: str(obj(c.pendingSwitchboardIntegration).name),
});

export function chatMessage(m: Json): ChatMessage {
  const author = obj(m.author);
  const content = obj(m.content);
  const type = str(content.type) ?? "text";
  const items = list(content.items).map((i) => str(i.title)).filter(Boolean).join(" · ");
  return {
    id: str(m.id) ?? "",
    at: str(m.received),
    fromUser: author.type === "user",
    author: str(author.displayName),
    channel: str(obj(m.source).type),
    type,
    text: str(content.text) ?? str(content.textFallback) ?? str(content.altText) ?? (items || null),
    mediaUrl: https(content.mediaUrl),
  };
}

export const user = (u: Json): MessagingUser => {
  const profile = obj(u.profile);
  return {
    id: str(u.id) ?? "",
    externalId: str(u.externalId),
    name: [str(profile.givenName), str(profile.surname)].filter(Boolean).join(" ") || null,
    email: str(profile.email),
    locale: str(profile.locale),
    authenticated: u.authenticated === true,
    signedUpAt: str(u.signedUpAt),
  };
};

/** Detalhes técnicos úteis para diagnóstico; o "raw" do canal não sai. */
const INFO_KEYS = ["currentUrl", "currentTitle", "os", "osVersion", "appName", "appVersion", "devicePlatform", "browserLanguage", "vendor", "sdkVersion"];

export const client = (c: Json): MessagingClient => ({
  type: str(c.type) ?? "desconhecido",
  status: str(c.status),
  externalId: c.type === "sdk" ? null : str(c.externalId),
  name: str(c.displayName),
  lastSeen: str(c.lastSeen),
  info: Object.fromEntries(INFO_KEYS.flatMap((k) => (str(obj(c.info)[k]) ? [[k, str(obj(c.info)[k])!.slice(0, 500)]] : []))),
});
