import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth";
import { buildAuthorizeUrl, oauthConfigured } from "@/lib/zendesk/oauth";

export async function GET(req: NextRequest) {
  await requireUserId();
  const subdomain = (req.nextUrl.searchParams.get("subdomain") ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(subdomain) || !oauthConfigured()) {
    return NextResponse.redirect(new URL("/connect?error=oauth", req.url));
  }
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(buildAuthorizeUrl(subdomain, state));
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
  res.cookies.set("zd_oauth_state", state, opts);
  res.cookies.set("zd_oauth_sub", subdomain, opts);
  return res;
}
