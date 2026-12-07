import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";
import { testTrigger } from "@/lib/admin/write";

const values = z.record(z.string().max(100), z.string().max(5000));
const body = z.object({
  trigger: z.record(z.string(), z.unknown()),
  scenario: z.object({
    update: z.enum(["Create", "Change"]),
    facts: values,
    previous: values,
    message: z.string().max(5000),
    messagePublic: z.boolean(),
  }),
  options: z.object({ skipExternal: z.boolean(), updateBy: z.enum(["customer", "agent"]), keepTicket: z.boolean() }),
});

/** Teste real de um gatilho: cria uma cópia e um ticket de teste e apaga depois. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/trigger-test">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    return adminJson(await testTrigger({ conn, userId }, await readBody(req, body)));
  } catch (err) {
    return adminError(err);
  }
}
