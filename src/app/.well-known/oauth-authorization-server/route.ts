import { connection } from "next/server";
import { authorizationServerMetadata, json, preflight } from "@/lib/mcp/http";

export async function GET() {
  await connection();
  return json(authorizationServerMetadata(), { headers: { "Cache-Control": "public, max-age=300" } });
}
export const OPTIONS = preflight;
