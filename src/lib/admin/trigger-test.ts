import { randomBytes } from "node:crypto";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError, toAdminError } from "./errors";
import { TEST_USER, planTest, readAudits, type Audit, type TestEvent, type TestOptions, type TestPlan } from "./rules/test-plan";
import type { Scenario } from "./rules/simulate";
import { actionErrors } from "./rules/validate";

type Json = Record<string, unknown>;

export type TestInput = { trigger: Json; scenario: Scenario; options: TestOptions & { keepTicket: boolean } };
export type TestResult = {
  fired: boolean;
  events: TestEvent[];
  ticketId: string | null;
  ticketKept: boolean;
  tag: string;
  /** O que não deu para apagar. */
  leftovers: string[];
  error: string | null;
};

const send = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** O cliente de teste é sempre um usuário final em um domínio reservado: ninguém recebe os e-mails. */
async function testUserId(conn: ZendeskConnection): Promise<number> {
  const { users = [] } = await zendeskJson<{ users?: { id: number; email?: string; role?: string }[] }>(conn, `/api/v2/users/search?query=${encodeURIComponent(`email:${TEST_USER.email}`)}`);
  const found = users.find((u) => u.email?.toLowerCase() === TEST_USER.email);
  if (found) {
    if (found.role !== "end-user") throw new AdminHttpError(409, `${TEST_USER.email} existe nesta instância com um papel diferente de usuário final.`);
    return found.id;
  }
  const { user } = await zendeskJson<{ user: { id: number } }>(conn, "/api/v2/users", send("POST", { user: { ...TEST_USER, role: "end-user", verified: true } }));
  return user.id;
}

async function remove(conn: ZendeskConnection, path: string): Promise<boolean> {
  try {
    const res = await zendeskFetch(conn, path, { method: "DELETE" });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/**
 * Cria a cópia restrita à tag, o ticket de teste, lê o que aconteceu e apaga tudo.
 * A cópia é removida sempre; o ticket, a menos que peçam para manter.
 */
export async function runTest(conn: ZendeskConnection, input: TestInput): Promise<{ result: TestResult; plan: TestPlan }> {
  const [invalid] = actionErrors("triggers", input.trigger);
  if (invalid) throw new AdminHttpError(400, invalid);
  const tag = `zc_teste_${randomBytes(5).toString("hex")}`;
  const plan = planTest(input.trigger, input.scenario, tag, input.options);
  const customer = await testUserId(conn);

  const { trigger } = await zendeskJson<{ trigger: { id: number } }>(conn, "/api/v2/triggers", send("POST", { trigger: plan.trigger }));
  const result: TestResult = { fired: false, events: [], ticketId: null, ticketKept: false, tag, leftovers: [], error: null };
  try {
    const comment = plan.create.comment as Json;
    const { ticket } = await zendeskJson<{ ticket: { id: number } }>(
      conn, "/api/v2/tickets", send("POST", { ticket: { ...plan.create, requester_id: customer, comment: { ...comment, author_id: customer } } }),
    );
    result.ticketId = String(ticket.id);
    if (plan.update) {
      const update = { ...plan.update };
      if (update.comment && input.options.updateBy === "customer") update.comment = { ...(update.comment as Json), author_id: customer };
      await zendeskJson(conn, `/api/v2/tickets/${ticket.id}`, send("PUT", { ticket: update }));
    }
    const { ticket: final } = await zendeskJson<{ ticket: { tags?: string[] } }>(conn, `/api/v2/tickets/${ticket.id}`);
    const { audits = [] } = await zendeskJson<{ audits?: Audit[] }>(conn, `/api/v2/tickets/${ticket.id}/audits`);
    result.events = readAudits(audits, String(trigger.id), String(customer));
    result.fired = Boolean(final.tags?.includes(plan.markerTag)) || result.events.some((e) => e.fromCopy);
  } catch (err) {
    result.error = toAdminError(err).message;
  } finally {
    if (!(await remove(conn, `/api/v2/triggers/${trigger.id}`))) result.leftovers.push(`gatilho “${String(plan.trigger.title)}” (#${trigger.id})`);
    if (result.ticketId) {
      if (input.options.keepTicket) result.ticketKept = true;
      else if (!(await remove(conn, `/api/v2/tickets/${result.ticketId}`))) {
        result.ticketKept = true;
        result.leftovers.push(`ticket #${result.ticketId}`);
      }
    }
  }
  return { result, plan };
}
