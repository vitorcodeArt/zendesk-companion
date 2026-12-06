import { NextRequest } from "next/server";
import { z } from "zod";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson, readBody } from "@/lib/admin/http";

const body = z.object({
  view: z.object({ all: z.array(z.unknown()), any: z.array(z.unknown()).optional(), output: z.record(z.string(), z.unknown()).optional() }),
});

/** Prévia dos tickets de uma visualização ainda não salva. POST na Zendesk, mas não grava nada. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/views/preview">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId, { write: false /* leitura */ });
    const { view } = await readBody(req, body);
    const res = await zendeskJson<{ columns?: unknown[]; rows?: unknown[] }>(conn, "/api/v2/views/preview?per_page=15", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view }),
    });
    return adminJson({ columns: res.columns ?? [], rows: res.rows ?? [] });
  } catch (err) {
    return adminError(err);
  }
}
