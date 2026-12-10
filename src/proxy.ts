import { NextResponse } from "next/server";
import { rawAuth as auth } from "@/lib/auth";
import { hasConfirmedConnection } from "@/lib/zendesk/connection-service";

// Sem sessão → /login. Sem conexão Zendesk confirmada → /connect.
// (Proxy roda em Node.js no Next 16, então pode consultar o banco.)
export const proxy = auth(async (req) => {
  const url = req.nextUrl.clone();
  const userId = req.auth?.user?.id;
  if (!userId) {
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (!(await hasConfirmedConnection(userId))) {
    url.pathname = "/connect";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
});

export const config = {
  // Fora do gate: login/connect, /oauth (consentimento do MCP, valida a sessão sozinho), rotas de API
  // (cada uma valida a sessão; /api/mcp e /api/oauth/* usam OAuth), /.well-known/*, estáticos e /dev.
  matcher: ["/((?!login|connect|oauth|api|dev|\\.well-known|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|icons/).*)"],
};
