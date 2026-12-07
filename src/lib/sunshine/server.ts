import type { ZendeskConnection } from "@/generated/prisma/client";
import { decrypt } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { segment, sunshineGet, SunshineError, type SunshineAuth } from "./client";
import * as shape from "./shape";
import type { Channel, ConversationDetail, Overview, UserDetail } from "./types";

type Json = Record<string, unknown>;
const MAX_WEBHOOK_INTEGRATIONS = 20;

/** Chave da instância (já conferida como do usuário por quem chama) ou null. */
export async function sunshineAuth(conn: Pick<ZendeskConnection, "id" | "subdomain">): Promise<SunshineAuth | null> {
  const cfg = await prisma.sunshineConfig.findUnique({ where: { connectionId: conn.id } });
  return cfg ? { subdomain: conn.subdomain, appId: cfg.appId, keyId: cfg.keyId, secret: decrypt(cfg.secretEnc) } : null;
}

const MAX_PAGES = 10;

/** Todas as integrações (canais) do app, seguindo o cursor da API. */
export async function listChannels(auth: SunshineAuth): Promise<Channel[]> {
  const out: Channel[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r: { integrations?: Json[]; meta?: { hasMore?: boolean; afterCursor?: string } } = await sunshineGet(
      auth, "/integrations", { "page[size]": "100", ...(after ? { "page[after]": after } : {}) },
    );
    out.push(...(r.integrations ?? []).map(shape.channel));
    after = r.meta?.hasMore ? (r.meta.afterCursor ?? null) : null;
    if (!after) break;
  }
  return out;
}

/** Canais, switchboard e webhooks. O que falhar vira aviso, sem derrubar o resto. */
export async function overview(auth: SunshineAuth): Promise<Overview> {
  const warnings: string[] = [];
  const part = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof SunshineError)) throw err;
      warnings.push(`${label}: ${err.message}`);
      return fallback;
    }
  };

  // sem acesso ao app não há o que mostrar: este erro sobe
  const app = await sunshineGet<{ app?: Json }>(auth);
  const channels = await part("Canais", () => listChannels(auth), []);

  const switchboard = await part<Overview["switchboard"]>("Switchboard", async () => {
    const r = await sunshineGet<{ switchboards?: Json[] }>(auth, "/switchboards");
    const sb = r.switchboards?.[0];
    if (!sb) return null;
    const items = await sunshineGet<{ switchboardIntegrations?: Json[] }>(auth, `/switchboards/${segment(String(sb.id))}/switchboardIntegrations`);
    const all = items.switchboardIntegrations ?? [];
    const nameOf = (id: unknown) => (all.find((i) => i.id === id)?.name as string | undefined) ?? null;
    return {
      enabled: sb.enabled === true,
      responders: all.map((i) => ({
        id: String(i.id), name: (i.name as string) ?? null, type: (i.integrationType as string) ?? null,
        isDefault: i.id === sb.defaultSwitchboardIntegrationId, next: nameOf(i.nextSwitchboardIntegrationId),
      })),
    };
  }, null);

  // só integrações personalizadas têm webhooks
  const custom = channels.filter((c) => c.type === "custom");
  if (custom.length > MAX_WEBHOOK_INTEGRATIONS) warnings.push(`Webhooks: lidos só das primeiras ${MAX_WEBHOOK_INTEGRATIONS} integrações.`);
  const webhooks: Overview["webhooks"] = [];
  for (const c of custom.slice(0, MAX_WEBHOOK_INTEGRATIONS)) {
    const found = await part(`Webhooks de ${c.name ?? c.id}`, async () => {
      const r = await sunshineGet<{ webhooks?: Json[] }>(auth, `/integrations/${segment(c.id)}/webhooks`);
      return (r.webhooks ?? []).map(shape.webhook);
    }, []);
    webhooks.push(...found.map((w) => ({ ...w, channel: c.name ?? c.id })));
  }

  const displayName = app.app?.displayName;
  return { appName: typeof displayName === "string" ? displayName : null, channels, switchboard, webhooks, warnings };
}

/** Conversa com as 100 últimas mensagens. */
export async function conversationDetail(auth: SunshineAuth, id: string): Promise<ConversationDetail> {
  const base = `/conversations/${segment(id)}`;
  const [c, p, m] = await Promise.all([
    sunshineGet<{ conversation: Json }>(auth, base),
    sunshineGet<{ participants?: Json[] }>(auth, `${base}/participants`),
    sunshineGet<{ messages?: Json[]; meta?: { hasMore?: boolean } }>(auth, `${base}/messages`),
  ]);
  return {
    conversation: shape.conversation(c.conversation),
    participants: (p.participants ?? []).map((x) => ({ userId: (x.userId as string) ?? null, externalId: (x.userExternalId as string) ?? null })),
    messages: (m.messages ?? []).map(shape.chatMessage),
    hasOlder: m.meta?.hasMore === true,
  };
}

export async function userDetail(auth: SunshineAuth, idOrExternalId: string): Promise<UserDetail> {
  const base = `/users/${segment(idOrExternalId)}`;
  const { user } = await sunshineGet<{ user: Json }>(auth, base);
  const [clients, conversations] = await Promise.all([
    sunshineGet<{ clients?: Json[] }>(auth, `${base}/clients`),
    sunshineGet<{ conversations?: Json[] }>(auth, "/conversations", { "filter[userId]": String(user.id) }),
  ]);
  return {
    user: shape.user(user),
    clients: (clients.clients ?? []).map(shape.client),
    conversations: (conversations.conversations ?? []).map(shape.conversation),
  };
}
