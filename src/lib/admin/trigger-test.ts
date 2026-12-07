import { randomBytes } from "node:crypto";
import type { ZendeskConnection } from "@/generated/prisma/client";
import { zendeskFetch, zendeskJson } from "@/lib/zendesk/client";
import { AdminHttpError, toAdminError } from "./errors";
import { TEST_USER, planTest, readAudits, type Audit, type TestEvent, type TestOptions, type TestPlan } from "./rules/test-plan";
import type { Scenario } from "./rules/simulate";
import type { SentTest } from "./rules/test-report";
import { actionErrors } from "./rules/validate";
import { getActions } from "./rules/model";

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
  /** O que foi enviado e como o ticket ficou, para diagnosticar. */
  sent: SentTest;
  ticket: Json | null;
};

const SNAPSHOT = ["id", "status", "custom_status_id", "priority", "type", "tags", "via", "group_id", "assignee_id", "brand_id", "ticket_form_id", "custom_fields", "is_public"];

export type StepId = "user" | "copy" | "create" | "update" | "read" | "cleanup";
export type Progress =
  | { type: "step"; id: StepId; status: "running" | "done" | "failed"; detail?: string }
  | { type: "events"; events: TestEvent[] };
export type OnProgress = (p: Progress) => void;

/** Gatilhos que comentam rodam de forma assíncrona: vale olhar mais de uma vez. */
const READS = 6;
const READ_WAIT_MS = 1500;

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
 * Cria a cópia restrita à tag, o ticket de teste, lê o que aconteceu e apaga tudo, avisando cada passo.
 * A cópia é removida sempre; o ticket, a menos que peçam para manter.
 */
export async function runTest(conn: ZendeskConnection, input: TestInput, onProgress: OnProgress = () => {}): Promise<{ result: TestResult; plan: TestPlan }> {
  const [invalid] = actionErrors("triggers", input.trigger);
  if (invalid) throw new AdminHttpError(400, invalid);
  const tag = `zc_teste_${randomBytes(5).toString("hex")}`;
  const plan = planTest(input.trigger, input.scenario, tag, input.options);

  let current: StepId = "user";
  const begin = (id: StepId) => {
    current = id;
    onProgress({ type: "step", id, status: "running" });
  };
  const done = (detail?: string) => onProgress({ type: "step", id: current, status: "done", detail });

  begin("user");
  const customer = await testUserId(conn);
  done(TEST_USER.email);

  begin("copy");
  const { trigger } = await zendeskJson<{ trigger: { id: number } }>(conn, "/api/v2/triggers", send("POST", { trigger: plan.trigger }));
  done(`#${trigger.id} ${String(plan.trigger.title)}`);

  const result: TestResult = { fired: false, events: [], ticketId: null, ticketKept: false, tag, leftovers: [], error: null, ticket: null,
    sent: { trigger: plan.trigger, create: plan.create, update: plan.update, removedConditions: plan.removedConditions, skippedActions: plan.skippedActions } };
  try {
    const read = async (ticketId: number) => {
      const { ticket } = await zendeskJson<{ ticket: Json & { tags?: string[] } }>(conn, `/api/v2/tickets/${ticketId}`);
      result.ticket = Object.fromEntries(SNAPSHOT.filter((k) => k in ticket).map((k) => [k, ticket[k]]));
      const { audits = [] } = await zendeskJson<{ audits?: Audit[] }>(conn, `/api/v2/tickets/${ticketId}/audits`);
      result.events = readAudits(audits, String(trigger.id), String(customer));
      result.fired = Boolean(ticket.tags?.includes(plan.markerTag)) || result.events.some((e) => e.fromCopy);
      onProgress({ type: "events", events: result.events });
    };

    begin("create");
    const comment = plan.create.comment as Json;
    const { ticket } = await zendeskJson<{ ticket: { id: number } }>(
      conn, "/api/v2/tickets", send("POST", { ticket: { ...plan.create, requester_id: customer, comment: { ...comment, author_id: customer } } }),
    );
    result.ticketId = String(ticket.id);
    done(`#${ticket.id}`);

    if (plan.update) {
      await read(ticket.id);
      begin("update");
      const update = { ...plan.update };
      if (update.comment && input.options.updateBy === "customer") update.comment = { ...(update.comment as Json), author_id: customer };
      await zendeskJson(conn, `/api/v2/tickets/${ticket.id}`, send("PUT", { ticket: update }));
      done();
    }

    begin("read");
    const replies = getActions(plan.trigger).some((a) => a.field === "reply_public");
    for (let i = 0; i < READS; i++) {
      await read(ticket.id);
      // a tag chega na hora; a resposta automática, um pouco depois
      if (result.fired && (!replies || result.events.some((e) => e.fromCopy && e.kind === "message"))) break;
      if (i < READS - 1) await new Promise((r) => setTimeout(r, READ_WAIT_MS));
    }
    done(result.fired ? "o gatilho disparou" : "o gatilho não disparou");
  } catch (err) {
    result.error = toAdminError(err).message;
    onProgress({ type: "step", id: current, status: "failed", detail: result.error });
  } finally {
    begin("cleanup");
    if (!(await remove(conn, `/api/v2/triggers/${trigger.id}`))) result.leftovers.push(`gatilho “${String(plan.trigger.title)}” (#${trigger.id})`);
    if (result.ticketId) {
      if (input.options.keepTicket) result.ticketKept = true;
      else if (!(await remove(conn, `/api/v2/tickets/${result.ticketId}`))) {
        result.ticketKept = true;
        result.leftovers.push(`ticket #${result.ticketId}`);
      }
    }
    if (result.leftovers.length) onProgress({ type: "step", id: "cleanup", status: "failed", detail: `sobrou: ${result.leftovers.join(", ")}` });
    else done(result.ticketKept ? "cópia apagada; ticket mantido" : "cópia e ticket apagados");
  }
  return { result, plan };
}
