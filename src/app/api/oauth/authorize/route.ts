import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { appUrl } from "@/lib/mcp/config";
import { validateAuthorizeRequest } from "@/lib/mcp/authorize";
import { prismaStore } from "@/lib/mcp/store";

/**
 * GET /api/oauth/authorize — valida o pedido; sem sessão manda para /login (e volta aqui);
 * com sessão segue para a tela de consentimento (/oauth/consent), que repete a validação.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const check = await validateAuthorizeRequest(prismaStore, q);

  if (!check.ok && !check.redirectable) {
    // client/redirect_uri inválidos: nunca redirecionar para uma URL não validada
    return NextResponse.json({ error: check.error, error_description: check.description }, { status: 400 });
  }
  if (!check.ok) {
    const back = new URL(check.redirectUri);
    back.searchParams.set("error", check.error);
    back.searchParams.set("error_description", check.description);
    if (check.state) back.searchParams.set("state", check.state);
    back.searchParams.set("iss", appUrl());
    return NextResponse.redirect(back);
  }

  const session = await auth();
  const base = appUrl();
  if (!session?.user?.id) {
    const login = new URL("/login", base);
    login.searchParams.set("next", `/api/oauth/authorize?${q.toString()}`);
    return NextResponse.redirect(login);
  }
  return NextResponse.redirect(new URL(`/oauth/consent?${q.toString()}`, base));
}
