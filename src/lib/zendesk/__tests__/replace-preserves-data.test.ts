import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { upsertApiTokenConnection, upsertOAuthConnection } from "../connection-service";

// Integração com Postgres REAL: cria e apaga dados. Só roda contra banco local, nunca contra Neon/produção.
const isLocalDb = /^postgres(ql)?:\/\/[^/]*@(localhost|127\.0\.0\.1)(:|\/)/.test(process.env.DATABASE_URL ?? "");
describe.skipIf(!isLocalDb)("substituir OAuth por API token", () => {
  const email = `t-${Date.now()}@test.local`;
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });

  it("preserva TrackedView, TicketCache e TicketNote", async () => {
    const user = await prisma.user.create({ data: { email } });
    const profile = { id: 1, name: "N", email: "a@b.com", role: "agent" };
    const oauth = await upsertOAuthConnection({ userId: user.id, subdomain: "acme", accessToken: "at", profile });
    await prisma.trackedView.create({ data: { connectionId: oauth.id, zendeskViewId: "10" } });
    await prisma.ticketCache.create({ data: { connectionId: oauth.id, zendeskTicketId: "5", data: {} } });
    await prisma.ticketNote.create({ data: { connectionId: oauth.id, zendeskTicketId: "5", body: "nota" } });

    const r = await upsertApiTokenConnection({
      userId: user.id, subdomain: "acme", email: "a@b.com", token: "t", profile, replaceOAuth: true,
    });
    expect(r).toEqual({ status: "saved", connectionId: oauth.id, confirmed: false });

    const conn = await prisma.zendeskConnection.findUniqueOrThrow({
      where: { id: oauth.id },
      include: { views: true, tickets: true, notes: true },
    });
    expect(conn.authType).toBe("API_TOKEN");
    expect(conn.accessTokenEnc).toBeNull();
    expect([conn.views.length, conn.tickets.length, conn.notes.length]).toEqual([1, 1, 1]);
  });
});
