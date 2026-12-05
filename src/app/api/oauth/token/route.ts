import { connection } from "next/server";
import { json, preflight } from "@/lib/mcp/http";
import { handleTokenRequest } from "@/lib/mcp/oauth";
import { OAuthError } from "@/lib/mcp/register";
import { prismaStore } from "@/lib/mcp/store";

export async function POST(req: Request) {
  await connection();
  try {
    if (!(req.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded"))
      throw new OAuthError("invalid_request", "Content-Type deve ser application/x-www-form-urlencoded");
    const text = await req.text();
    if (text.length > 8 * 1024) throw new OAuthError("invalid_request", "Corpo grande demais");
    const tokens = await handleTokenRequest(prismaStore, new URLSearchParams(text));
    return json(tokens, { headers: { Pragma: "no-cache" } });
  } catch (err) {
    if (err instanceof OAuthError) {
      return json(
        { error: err.code, error_description: err.description },
        { status: err.status, headers: err.status === 401 ? { "WWW-Authenticate": "Basic" } : undefined },
      );
    }
    throw err;
  }
}
export const OPTIONS = preflight;
