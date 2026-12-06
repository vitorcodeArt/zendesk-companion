import { NextRequest, NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { exchangeCode, oauthScope } from "@/lib/zendesk/oauth";
import { upsertOAuthConnection } from "@/lib/zendesk/connection-service";
import { logError } from "@/lib/zendesk/sanitize";

type Cfg = { admin: boolean; custom: boolean; clientId: string; clientSecret: string };

export async function GET(req: NextRequest) {
  const userId = await requireUserId();
  const fail = () => NextResponse.redirect(new URL("/connect?error=oauth", req.url));
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const subdomain = req.cookies.get("zd_oauth_sub")?.value;
  const cfgCookie = req.cookies.get("zd_oauth_cfg")?.value;
  if (!code || !state || state !== req.cookies.get("zd_oauth_state")?.value || !subdomain || !cfgCookie) return fail();

  let cfg: Cfg;
  try {
    cfg = JSON.parse(decrypt(cfgCookie));
  } catch {
    return fail();
  }
  const creds = { clientId: cfg.clientId, clientSecret: cfg.clientSecret };

  let confirmed = false;
  try {
    const t = await exchangeCode(subdomain, code, creds, oauthScope(cfg.admin));
    const me = await fetch(`https://${subdomain}.zendesk.com/api/v2/users/me.json`, {
      headers: { Authorization: `Bearer ${t.access_token}` },
    });
    if (!me.ok) return fail();
    const { user } = await me.json();
    const conn = await upsertOAuthConnection({
      userId, subdomain, accessToken: t.access_token, refreshToken: t.refresh_token,
      expiresIn: t.expires_in, profile: user, isAdminConnection: cfg.admin,
      ...(cfg.custom ? { oauthClient: creds } : {}),
    });
    confirmed = Boolean(conn.confirmedAt);
  } catch (err) {
    logError("oauth callback", err, [code, cfg.clientSecret]);
    return fail();
  }
  const res = NextResponse.redirect(new URL(confirmed ? "/settings" : "/connect", req.url));
  for (const c of ["zd_oauth_state", "zd_oauth_sub", "zd_oauth_cfg"]) res.cookies.delete(c);
  return res;
}
