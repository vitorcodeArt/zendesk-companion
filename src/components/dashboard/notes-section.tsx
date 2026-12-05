"use client";

import { useState } from "react";
import { LuEllipsis, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { noteDate } from "@/lib/dashboard/derive";
import type { NoteDTO, NoteKind } from "@/lib/dashboard/types";
import { useNoteMutations } from "./use-ticket-detail";

const kindMeta: Record<NoteKind, { label: string; tone: Tone }> = {
  NOTE: { label: "Nota", tone: "neutral" },
  SOLUTION: { label: "Solução", tone: "success" },
  STEP: { label: "Passo", tone: "info" },
};
const kindOptions = (Object.keys(kindMeta) as NoteKind[]).map((k) => ({ value: k, label: kindMeta[k].label }));

function NoteForm({
  initial,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  initial?: { kind: NoteKind; body: string };
  onSubmit: (v: { kind: NoteKind; body: string }) => void;
  onCancel: () => void;
  autoFocus?: boolean;
}) {
  const [kind, setKind] = useState<NoteKind>(initial?.kind ?? "NOTE");
  const [body, setBody] = useState(initial?.body ?? "");
  const valid = body.trim().length > 0;
  return (
    <form
      className="space-y-3 rounded-lg border border-line bg-surface-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ kind, body: body.trim() });
      }}
    >
      <Segmented label="Tipo da nota" value={kind} onChange={setKind} options={kindOptions} />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        autoFocus={autoFocus}
        rows={4}
        maxLength={5000}
        aria-label="Texto da nota"
        placeholder="O que você fez, descobriu ou combinou com o cliente?"
        className="w-full resize-y rounded-lg border border-line bg-surface p-3 text-base text-text placeholder:text-muted focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!valid}>Salvar</Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}

export function NotesSection({
  connectionId,
  ticketId,
  notes,
  now,
}: {
  connectionId: string;
  ticketId: number;
  notes: NoteDTO[];
  now: number;
}) {
  const { create, update, remove } = useNoteMutations(connectionId, ticketId);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const failed = create.isError || update.isError || remove.isError;

  return (
    <section aria-labelledby="notes-title" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="notes-title" className="text-base font-bold text-text">
          Minhas notas <span className="font-normal text-muted">· contexto para o Claude</span>
        </h2>
        {!adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <LuPlus aria-hidden className="size-4" /> Adicionar
          </Button>
        )}
      </div>

      {failed && (
        <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger-fg">
          Não foi possível salvar a alteração. Ela foi desfeita; tente novamente.
        </p>
      )}

      {adding && (
        <NoteForm
          autoFocus
          onCancel={() => setAdding(false)}
          onSubmit={(v) => {
            create.mutate({ ...v, tempId: `tmp-${crypto.randomUUID()}` });
            setAdding(false);
          }}
        />
      )}

      {notes.length === 0 && !adding ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">
          Nenhuma nota ainda. Registre o que você fez (solução, passos) para o Claude responder com contexto.
        </p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n) =>
            editingId === n.id ? (
              <li key={n.id}>
                <NoteForm
                  autoFocus
                  initial={n}
                  onCancel={() => setEditingId(null)}
                  onSubmit={(v) => {
                    update.mutate({ id: n.id, ...v });
                    setEditingId(null);
                  }}
                />
              </li>
            ) : (
              <li key={n.id} className="flex items-start gap-3 rounded-lg border border-line bg-surface p-3">
                <Badge tone={kindMeta[n.kind].tone} className="mt-0.5">{kindMeta[n.kind].label}</Badge>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm whitespace-pre-wrap break-words text-text">{n.body}</p>
                  <p className="text-xs text-muted">{noteDate(n.createdAt, now)}</p>
                </div>
                {!n.id.startsWith("tmp-") && (
                  <Menu
                    align="right"
                    trigger={({ props }) => (
                      <Button variant="ghost" size="sm" className="-my-1 -mr-1 max-sm:min-w-11" aria-label="Ações da nota" {...props}>
                        <LuEllipsis aria-hidden className="size-4" />
                      </Button>
                    )}
                  >
                    <MenuItem onSelect={() => setEditingId(n.id)}>
                      <LuPencil aria-hidden className="size-4" /> Editar
                    </MenuItem>
                    <MenuItem
                      onSelect={() => {
                        if (confirm("Excluir esta nota?")) remove.mutate(n.id);
                      }}
                    >
                      <LuTrash2 aria-hidden className="size-4" /> Excluir
                    </MenuItem>
                  </Menu>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
