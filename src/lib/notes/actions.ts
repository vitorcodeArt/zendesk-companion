"use server";

import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { NoteDTO } from "@/lib/dashboard/types";

const kind = z.enum(["NOTE", "SOLUTION", "STEP"]);
const body = z.string().trim().min(1, "Escreva algo").max(5000, "Máximo de 5000 caracteres");

type Row = { id: string; kind: NoteDTO["kind"]; body: string; createdAt: Date; updatedAt: Date };
const toDto = (n: Row): NoteDTO => ({
  id: n.id, kind: n.kind, body: n.body, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString(),
});

async function ownedNote(userId: string, id: string) {
  const note = await prisma.ticketNote.findFirst({ where: { id, connection: { userId } } });
  if (!note) throw new Error("Nota não encontrada");
  return note;
}

export async function createNote(input: {
  connectionId: string;
  ticketId: string;
  kind: NoteDTO["kind"];
  body: string;
}): Promise<NoteDTO> {
  const userId = await requireUserId();
  const data = z.object({ connectionId: z.string().min(1), ticketId: z.string().regex(/^\d+$/), kind, body }).parse(input);
  const conn = await prisma.zendeskConnection.findFirst({ where: { id: data.connectionId, userId }, select: { id: true } });
  if (!conn) throw new Error("Conexão não encontrada");
  return toDto(
    await prisma.ticketNote.create({
      data: { connectionId: conn.id, zendeskTicketId: data.ticketId, kind: data.kind, body: data.body },
    }),
  );
}

export async function updateNote(input: { id: string; kind: NoteDTO["kind"]; body: string }): Promise<NoteDTO> {
  const userId = await requireUserId();
  const data = z.object({ id: z.string().min(1), kind, body }).parse(input);
  await ownedNote(userId, data.id);
  return toDto(await prisma.ticketNote.update({ where: { id: data.id }, data: { kind: data.kind, body: data.body } }));
}

export async function deleteNote(id: string): Promise<void> {
  const userId = await requireUserId();
  await ownedNote(userId, id);
  await prisma.ticketNote.delete({ where: { id } });
}
