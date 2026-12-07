import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/tickets/rich-text";
import { zendeskFetch } from "@/lib/zendesk/client";
import { ZendeskApiError, ZendeskAuthError } from "@/lib/zendesk/errors";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST (corpo = bytes da imagem): envia um anexo à Zendesk para ser citado na resposta.
 * Só é chamada no momento do envio, depois da confirmação do usuário.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/tickets/[connectionId]/[ticketId]/uploads">) {
  const userId = (await auth())?.user?.id;
  if (!userId) return fail("Sessão expirada. Entre novamente.", 401);
  // exigir um tipo de imagem também impede envio por formulário de outro site (CSRF)
  const type = req.headers.get("content-type") ?? "";
  if (!IMAGE_TYPES.includes(type)) return fail("Envie uma imagem PNG, JPG, GIF ou WebP.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) return fail("Imagem maior que 4 MB.", 413);

  const { connectionId } = await ctx.params;
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: connectionId, userId, confirmedAt: { not: null } } });
  if (!conn) return fail("Conexão não encontrada.", 404);
  if (conn.needsReconnect) return fail("Reconecte a instância antes de enviar.", 409);

  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return fail("Imagem vazia ou maior que 4 MB.", 413);
  const name = `imagem-${Date.now()}.${type.split("/")[1].replace("jpeg", "jpg")}`;
  try {
    const res = await zendeskFetch(conn, `/api/v2/uploads.json?filename=${name}`, {
      method: "POST",
      headers: { "Content-Type": type },
      body: bytes,
    });
    const { upload } = (await res.json()) as { upload: { token: string; attachment: { content_url: string } } };
    return NextResponse.json({ token: upload.token, url: upload.attachment.content_url }, { status: 201 });
  } catch (err) {
    if (err instanceof ZendeskAuthError) return fail("Credenciais inválidas. Reconecte a instância.", 409);
    if (err instanceof ZendeskApiError && err.status === 403) return fail("Sem permissão para anexar nesta conexão.", 403);
    return fail("A Zendesk não aceitou a imagem. Tente novamente.", 502);
  }
}
