import { NextRequest } from "next/server";
import { z } from "zod";
import { adminContext, adminError, readBody } from "@/lib/admin/http";
import { toAdminError } from "@/lib/admin/errors";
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

/**
 * Teste real de um gatilho: cria uma cópia e um ticket de teste e apaga depois.
 * Responde em NDJSON, uma linha por passo, para a tela mostrar o teste acontecendo.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/trigger-test">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn, userId } = await adminContext(connectionId, { write: true });
    const input = await readBody(req, body);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        // se a pessoa fechar a tela o teste segue até apagar o que criou
        const emit = (line: unknown) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
          } catch {}
        };
        try {
          emit({ type: "result", result: await testTrigger({ conn, userId }, input, emit) });
        } catch (err) {
          emit({ type: "error", error: toAdminError(err).message });
        }
        try {
          controller.close();
        } catch {}
      },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (err) {
    return adminError(err);
  }
}
