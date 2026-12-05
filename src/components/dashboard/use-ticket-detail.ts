"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NoteDTO, NoteKind, TicketDetailResponse } from "@/lib/dashboard/types";
import { createNote, deleteNote, updateNote } from "@/lib/notes/actions";
import { REFETCH_MS } from "./use-dashboard";

export class NeedsReconnectError extends Error {}

export function useTicketDetail(connectionId: string | null, ticketId: number | null) {
  return useQuery({
    queryKey: ["ticket", connectionId, ticketId],
    enabled: Boolean(connectionId && ticketId),
    queryFn: async ({ signal }): Promise<TicketDetailResponse> => {
      const res = await fetch(`/api/tickets/${connectionId}/${ticketId}`, { signal });
      if (res.status === 409) throw new NeedsReconnectError();
      if (!res.ok) throw new Error("Falha ao carregar o ticket");
      return res.json();
    },
    refetchInterval: REFETCH_MS,
    refetchIntervalInBackground: false,
  });
}

/** CRUD de notas com update otimista: aplica na hora, reverte se o servidor falhar. */
export function useNoteMutations(connectionId: string, ticketId: number) {
  const qc = useQueryClient();
  const key = ["ticket", connectionId, ticketId];

  async function optimistic(change: (notes: NoteDTO[]) => NoteDTO[]) {
    await qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<TicketDetailResponse>(key);
    if (prev) qc.setQueryData<TicketDetailResponse>(key, { ...prev, notes: change(prev.notes) });
    return { prev };
  }
  const rollback = (_e: unknown, _v: unknown, ctx?: { prev?: TicketDetailResponse }) => {
    if (ctx?.prev) qc.setQueryData(key, ctx.prev);
  };
  const replace = (match: string, next: NoteDTO) =>
    qc.setQueryData<TicketDetailResponse>(key, (d) =>
      d ? { ...d, notes: d.notes.map((n) => (n.id === match ? next : n)) } : d,
    );

  const create = useMutation({
    mutationFn: (v: { kind: NoteKind; body: string; tempId: string }) =>
      createNote({ connectionId, ticketId: String(ticketId), kind: v.kind, body: v.body }),
    onMutate: (v) => {
      const now = new Date().toISOString();
      return optimistic((n) => [{ id: v.tempId, kind: v.kind, body: v.body, createdAt: now, updatedAt: now }, ...n]);
    },
    onError: rollback,
    onSuccess: (saved, v) => replace(v.tempId, saved),
  });

  const update = useMutation({
    mutationFn: (v: { id: string; kind: NoteKind; body: string }) => updateNote(v),
    onMutate: (v) =>
      optimistic((n) => n.map((x) => (x.id === v.id ? { ...x, kind: v.kind, body: v.body } : x))),
    onError: rollback,
    onSuccess: (saved) => replace(saved.id, saved),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteNote(id),
    onMutate: (id) => optimistic((n) => n.filter((x) => x.id !== id)),
    onError: rollback,
  });

  return { create, update, remove };
}
