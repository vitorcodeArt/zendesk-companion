import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userInstances } from "@/lib/links/server";

/** Instâncias do usuário (sem credenciais) e qual é a de trabalho. */
export async function GET() {
  const userId = (await auth())?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await userInstances(userId), { headers: { "Cache-Control": "no-store" } });
}
