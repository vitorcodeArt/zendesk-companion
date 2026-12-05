import { connection } from "next/server";
import { json, preflight } from "@/lib/mcp/http";
import { OAuthError, registerClient } from "@/lib/mcp/register";
import { prismaStore } from "@/lib/mcp/store";

const MAX_BODY = 16 * 1024;

/** Dynamic Client Registration (RFC 7591). */
export async function POST(req: Request) {
  await connection();
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) throw new OAuthError("invalid_client_metadata", "Corpo grande demais");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new OAuthError("invalid_client_metadata", "JSON inválido");
    }
    return json(await registerClient(prismaStore, body), { status: 201 });
  } catch (err) {
    if (err instanceof OAuthError) return json({ error: err.code, error_description: err.description }, { status: err.status });
    throw err;
  }
}
export const OPTIONS = preflight;
