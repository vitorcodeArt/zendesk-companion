import { NextRequest, NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth";
import { exchangeCode } from "@/lib/zendesk/oauth";
import { upsertOAuthConnection } from "@/lib/zendesk/connection-service";
import { logError } from "@/lib/zendesk/sanitize";

export async function GET(req: NextRequest) {
  const userId = await requireUserId();
  const fail = () => NextResponse.redirect(new URL("/connect?error=oauth", req.url));
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const subdomain = req.cookies.get("zd_oauth_sub")?.value;
  if (!code || !state || state !== req.cookies.get("zd_oauth_state")?.value || !subdomain) return fail();

  let confirmed = false;
  try {
    const t = await exchangeCode(subdomain, code);
    const me = await fetch(`https://${subdomain}.zendesk.com/api/v2/users/me.json`, {
      headers: { Authorization: `Bearer ${t.access_token}` },
    });
    if (!me.ok) return fail();
    const { user } = await me.json();
    const conn = await upsertOAuthConnection({
      userId, subdomain, accessToken: t.access_token, refreshToken: t.refresh_token,
      expiresIn: t.expires_in, profile: user,
    });
    confirmed = Boolean(conn.confirmedAt);
  } catch (err) {
    logError("oauth callback", err, [code]);
    return fail();
  }
  const res = NextResponse.redirect(new URL(confirmed ? "/settings" : "/connect", req.url));
  res.cookies.delete("zd_oauth_state");
  res.cookies.delete("zd_oauth_sub");
  return res;
}
