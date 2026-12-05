import { connection } from "next/server";
import { json, preflight, protectedResourceMetadata } from "@/lib/mcp/http";

export async function GET() {
  await connection(); // lê APP_URL em runtime
  return json(protectedResourceMetadata(), { headers: { "Cache-Control": "public, max-age=300" } });
}
export const OPTIONS = preflight;
