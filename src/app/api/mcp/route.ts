import { connection } from "next/server";
import { handleMcpRequest } from "@/lib/mcp/handler";
import { preflight } from "@/lib/mcp/http";

export const maxDuration = 60;

async function handle(req: Request) {
  await connection();
  return handleMcpRequest(req);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = preflight;
