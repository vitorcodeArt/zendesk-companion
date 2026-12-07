import { NextResponse } from "next/server";
import { SunshineError } from "./client";

/** Erro da Sunshine como resposta; 401/403 dela viram 502 para não parecer sessão expirada no app. */
export function sunshineErrorResponse(err: unknown) {
  if (!(err instanceof SunshineError)) return null;
  const status = err.status === 401 || err.status === 403 ? 502 : err.status;
  return NextResponse.json({ error: err.message }, { status, headers: { "Cache-Control": "no-store" } });
}
