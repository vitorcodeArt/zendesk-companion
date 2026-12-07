/**
 * Itens editados como um documento só (o item + partes com endpoints próprios): agendas (intervalos/feriados),
 * grupos e organizações (membros) e usuários (grupos/organizações). Assim há uma confirmação, um registro no
 * histórico e um "Desfazer".
 */
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { toAdminError, AdminHttpError } from "./errors";
import { resourcePath, type ResourceDef } from "./resources";

type Json = Record<string, unknown>;
/** Resultado por item das associações aplicadas. */
export type ReportLine = { label: string; success: boolean; error?: string };
export const MAX_MEMBERSHIP_CHANGES = 100;

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function pages(conn: ZendeskConnection, path: string, key: string, max = 5): Promise<{ items: Json[]; users: Json[]; organizations: Json[] }> {
  const out = { items: [] as Json[], users: [] as Json[], organizations: [] as Json[] };
  let next: string | null = path;
  for (let i = 0; next && i < max; i++) {
    const body: Json = await zendeskJson<Json>(conn, next);
    out.items.push(...((body[key] as Json[] | undefined) ?? []));
    out.users.push(...((body.users as Json[] | undefined) ?? []));
    out.organizations.push(...((body.organizations as Json[] | undefined) ?? []));
    next = (body.next_page as string | null | undefined) ?? null;
  }
  // lista incompleta faria o salvamento remover membros que não apareceram
  if (next) throw new AdminHttpError(409, "Há associações demais para editar por aqui. Use o Admin Center.");
  return out;
}

async function attempt(report: ReportLine[], label: string, op: () => Promise<unknown>) {
  try {
    await op();
    report.push({ label, success: true });
  } catch (err) {
    report.push({ label, success: false, error: toAdminError(err).message });
  }
}

// --- Agendas -------------------------------------------------------------------

const holidaysPath = (def: ResourceDef, id: string) => `${resourcePath(def, def.endpoints.show, id)}/holidays`;
const listHolidays = async (conn: ZendeskConnection, def: ResourceDef, id: string) =>
  ((await zendeskJson<Json>(conn, holidaysPath(def, id))).holidays as Json[] | undefined) ?? [];

async function applySchedule(conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json): Promise<void> {
  if (Array.isArray(payload.intervals)) {
    await zendeskFetch(conn, `${resourcePath(def, def.endpoints.show, id)}/workweek`, json("PUT", { workweek: { intervals: payload.intervals } }));
  }
  if (!Array.isArray(payload.holidays)) return;
  const current = await listHolidays(conn, def, id);
  const wanted = payload.holidays as Json[];
  const fields = (h: Json) => ({ name: h.name, start_date: h.start_date, end_date: h.end_date });
  const base = holidaysPath(def, id);
  for (const old of current) {
    if (!wanted.some((h) => h.id === old.id)) await zendeskFetch(conn, `${base}/${old.id}`, { method: "DELETE" });
  }
  for (const h of wanted) {
    const old = current.find((c) => c.id === h.id);
    if (!old) await zendeskFetch(conn, base, json("POST", { holiday: fields(h) }));
    else if (JSON.stringify(fields(old)) !== JSON.stringify(fields(h))) await zendeskFetch(conn, `${base}/${old.id}`, json("PUT", { holiday: fields(h) }));
  }
}

// --- Associações (grupos e organizações) ---------------------------------------

type Side = {
  /** "group" | "organization" */
  kind: "group" | "organization";
  collection: "group_memberships" | "organization_memberships";
};
const GROUP: Side = { kind: "group", collection: "group_memberships" };
const ORG: Side = { kind: "organization", collection: "organization_memberships" };

export type Member = { user_id: number; name?: string; default: boolean };

const membershipsOfContainer = (side: Side, id: string) =>
  side.kind === "group"
    ? `/api/v2/groups/${id}/memberships?include=users&per_page=100`
    : `/api/v2/organizations/${id}/organization_memberships?include=users&per_page=100`;
const membershipsOfUser = (side: Side, userId: string) => `/api/v2/users/${userId}/${side.collection}?per_page=100${side.kind === "organization" ? "&include=organizations" : ""}`;

const add = (conn: ZendeskConnection, side: Side, containerId: number, userId: number) =>
  zendeskJson<Json>(conn, `/api/v2/${side.collection}`, json("POST", { [`${side.kind}_membership`]: { [`${side.kind}_id`]: containerId, user_id: userId } }))
    .then((r) => (r[`${side.kind}_membership`] as Json | undefined)?.id);
const remove = (conn: ZendeskConnection, side: Side, membershipId: unknown) => zendeskFetch(conn, `/api/v2/${side.collection}/${membershipId}`, { method: "DELETE" });
const makeDefault = (conn: ZendeskConnection, side: Side, userId: number, membershipId: unknown) =>
  zendeskFetch(conn, `/api/v2/users/${userId}/${side.collection}/${membershipId}/make_default`, json("PUT", {}));

function tooMany(n: number) {
  if (n > MAX_MEMBERSHIP_CHANGES) throw new AdminHttpError(400, `Altere no máximo ${MAX_MEMBERSHIP_CHANGES} associações por vez.`);
}

async function readMembers(conn: ZendeskConnection, side: Side, id: string): Promise<Member[]> {
  const { items, users } = await pages(conn, membershipsOfContainer(side, id), side.collection);
  const names = new Map(users.map((u) => [u.id, String(u.name ?? u.id)]));
  return items
    .map((m) => ({ user_id: Number(m.user_id), name: names.get(m.user_id), default: m.default === true }))
    .sort((a, b) => a.user_id - b.user_id);
}

async function applyMembers(conn: ZendeskConnection, side: Side, id: string, wanted: Member[]): Promise<ReportLine[]> {
  const { items: current } = await pages(conn, membershipsOfContainer(side, id), side.collection);
  const removed = current.filter((m) => !wanted.some((w) => w.user_id === Number(m.user_id)));
  const added = wanted.filter((w) => !current.some((m) => Number(m.user_id) === w.user_id));
  tooMany(removed.length + added.length);
  const report: ReportLine[] = [];
  const who = (userId: number) => wanted.find((w) => w.user_id === userId)?.name ?? `usuário ${userId}`;
  for (const m of removed) await attempt(report, `Remover usuário ${m.user_id}`, () => remove(conn, side, m.id));
  for (const w of added) {
    await attempt(report, `Adicionar ${who(w.user_id)}`, async () => {
      const membershipId = await add(conn, side, Number(id), w.user_id);
      if (w.default && membershipId) await makeDefault(conn, side, w.user_id, membershipId);
    });
  }
  for (const m of current) {
    const w = wanted.find((x) => x.user_id === Number(m.user_id));
    if (w?.default && m.default !== true) await attempt(report, `Grupo/organização padrão de ${who(w.user_id)}`, () => makeDefault(conn, side, w.user_id, m.id));
  }
  return report;
}

async function applyUserSide(conn: ZendeskConnection, side: Side, userId: string, wanted: number[] | null, defaultId: number | null): Promise<ReportLine[]> {
  const { items: current } = await pages(conn, membershipsOfUser(side, userId), side.collection);
  const key = `${side.kind}_id`;
  const label = side.kind === "group" ? "grupo" : "organização";
  const report: ReportLine[] = [];
  const ids = new Map(current.map((m) => [Number(m[key]), m.id]));
  if (wanted) {
    const removed = current.filter((m) => !wanted.includes(Number(m[key])));
    const added = wanted.filter((w) => !ids.has(w));
    tooMany(removed.length + added.length);
    for (const m of removed) await attempt(report, `Remover do ${label} ${m[key]}`, () => remove(conn, side, m.id));
    for (const w of added) {
      await attempt(report, `Adicionar ao ${label} ${w}`, async () => {
        ids.set(w, await add(conn, side, w, Number(userId)));
      });
    }
  }
  if (defaultId && ids.has(defaultId) && current.find((m) => Number(m[key]) === defaultId)?.default !== true) {
    await attempt(report, `Tornar ${label} ${defaultId} padrão`, () => makeDefault(conn, side, Number(userId), ids.get(defaultId)));
  }
  return report;
}

// --- Conteúdo dinâmico (variantes por idioma) -----------------------------------

const variantsPath = (def: ResourceDef, id: string) => `${resourcePath(def, def.endpoints.show, id)}/variants`;
const variantFields = (v: Json) => ({ locale_id: v.locale_id, content: v.content, default: v.default === true, active: v.active !== false });
const readVariants = async (conn: ZendeskConnection, def: ResourceDef, id: string) =>
  (await pages(conn, `${variantsPath(def, id)}?per_page=100`, "variants")).items;

async function applyVariants(conn: ZendeskConnection, def: ResourceDef, id: string, wanted: Json[]): Promise<ReportLine[]> {
  const current = await readVariants(conn, def, id);
  const base = variantsPath(def, id);
  const report: ReportLine[] = [];
  // pelo id; sem id (ou com um que já não existe), pelo idioma
  const match = (w: Json) => current.find((c) => c.id === w.id) ?? current.find((c) => c.locale_id === w.locale_id);
  const kept = new Set<unknown>();
  // a nova padrão vai primeiro: a Zendesk não deixa desmarcar nem desativar a padrão atual
  for (const w of [...wanted].sort((a, b) => Number(b.default === true) - Number(a.default === true))) {
    const old = match(w);
    const label = `Idioma ${w.locale_id}`;
    if (!old) await attempt(report, `Criar: ${label}`, () => zendeskJson(conn, base, json("POST", { variant: variantFields(w) })));
    else {
      kept.add(old.id);
      const next = variantFields(w);
      if (JSON.stringify(variantFields(old)) === JSON.stringify(next)) continue;
      // `default: false` na antiga padrão é recusado; a troca já foi feita pela nova
      const body = old.default === true && !next.default ? { locale_id: next.locale_id, content: next.content, active: next.active } : next;
      await attempt(report, `Atualizar: ${label}`, () => zendeskJson(conn, `${base}/${old.id}`, json("PUT", { variant: body })));
    }
  }
  for (const c of current) {
    if (!kept.has(c.id)) await attempt(report, `Excluir: idioma ${c.locale_id}`, () => zendeskFetch(conn, `${base}/${c.id}`, { method: "DELETE" }));
  }
  return report;
}

// --- Registro -------------------------------------------------------------------

type Composite = {
  /** Chaves que não vão no corpo do recurso. */
  parts: string[];
  /** Na criação as partes vão junto no corpo (a Zendesk exige). */
  createWithParts?: boolean;
  read: (conn: ZendeskConnection, def: ResourceDef, id: string, item: Json) => Promise<Json>;
  apply: (conn: ZendeskConnection, def: ResourceDef, id: string, payload: Json) => Promise<ReportLine[]>;
};

const container = (side: Side): Composite => ({
  parts: ["members"],
  read: async (conn, _def, id) => ({ members: await readMembers(conn, side, id) }),
  apply: async (conn, _def, id, p) => (Array.isArray(p.members) ? applyMembers(conn, side, id, p.members as Member[]) : []),
});

export const COMPOSITES: Record<string, Composite> = {
  schedules: {
    parts: ["intervals", "holidays"],
    read: async (conn, def, id) => ({ holidays: await listHolidays(conn, def, id) }),
    apply: async (conn, def, id, p) => {
      await applySchedule(conn, def, id, p);
      return [];
    },
  },
  "dynamic-content": {
    parts: ["variants", "default_locale_id"],
    createWithParts: true,
    read: async (conn, def, id) => ({
      variants: (await readVariants(conn, def, id)).map((v) => ({ id: v.id, ...variantFields(v) })).sort((a, b) => Number(a.locale_id) - Number(b.locale_id)),
    }),
    apply: async (conn, def, id, p) => (Array.isArray(p.variants) ? applyVariants(conn, def, id, p.variants as Json[]) : []),
  },
  groups: container(GROUP),
  organizations: container(ORG),
  users: {
    // `identities` é somente leitura; senhas nunca são enviadas
    parts: ["group_ids", "default_group_id", "organization_ids", "organization_id", "identities", "password"],
    read: async (conn, _def, id) => {
      const [groups, orgs, identities] = await Promise.all([
        pages(conn, membershipsOfUser(GROUP, id), GROUP.collection),
        pages(conn, membershipsOfUser(ORG, id), ORG.collection),
        // a API de identidades recusa alguns escopos OAuth; não impede ver o usuário
        zendeskJson<Json>(conn, `/api/v2/users/${id}/identities`).then((r) => (r.identities as Json[] | undefined) ?? []).catch(() => []),
      ]);
      const sorted = (list: Json[], key: string) => list.map((m) => Number(m[key])).sort((a, b) => a - b);
      return {
        group_ids: sorted(groups.items, "group_id"),
        default_group_id: groups.items.find((m) => m.default === true)?.group_id ?? null,
        organization_ids: sorted(orgs.items, "organization_id"),
        identities: identities.map((i) => ({ type: i.type, value: i.value, primary: i.primary, verified: i.verified })),
      };
    },
    apply: async (conn, _def, id, p) => {
      const report: ReportLine[] = [];
      if (Array.isArray(p.group_ids) || p.default_group_id) {
        report.push(...(await applyUserSide(conn, GROUP, id, Array.isArray(p.group_ids) ? (p.group_ids as number[]) : null, Number(p.default_group_id) || null)));
      }
      if (Array.isArray(p.organization_ids)) report.push(...(await applyUserSide(conn, ORG, id, p.organization_ids as number[], null)));
      return report;
    },
  },
};
